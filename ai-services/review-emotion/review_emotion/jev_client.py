"""Jev System One client for the offline review-emotion experiment."""

import json
import os
import sqlite3
import time
from contextlib import closing, contextmanager
from dataclasses import dataclass
from decimal import Decimal
from email.utils import parsedate_to_datetime
from http.client import HTTPException, HTTPSConnection
from urllib.request import Request

from review_emotion import EMOTIONS
from review_emotion.benchmark import questions
from review_emotion.benchmark.files import BenchmarkError, data_dir, sha256_bytes
from review_emotion.text import preprocess

MODEL = "jev-1.14.0"
ENDPOINT = "https://api.typesafe.ai/v1/systemone"
MAX_USD = Decimal("5")
# Price and the 64k-token request limit: https://docs.typesafe.ai/models. Output is free.
USD_PER_TOKEN = Decimal("0.042") / 1_000_000
MAX_TOKENS = 65_536


def request_body(text: str, sheet: dict | None = None) -> dict:
    sheet = questions.load() if sheet is None else sheet
    return {
        "model": MODEL,
        "state": {"review": preprocess(text)},
        "questions": {
            q["emotion"]: {
                "type": "noul",
                "instructions": q["instructions"],
                "criteria": q["criteria"],
            }
            for q in sheet["questions"]
        },
    }


@dataclass(frozen=True)
class Result:
    probs: dict[str, float]
    input_tokens: int
    latency_ms: float


def send(request: Request, timeout: float) -> tuple[int, bytes, str | None]:
    connection = HTTPSConnection(request.host, timeout=timeout)
    try:
        connection.request(request.method, request.selector, request.data, request.headers)
        response = connection.getresponse()
        return response.status, response.read(), response.getheader("Retry-After")
    finally:
        connection.close()


def _tokens(response: dict) -> int:
    usage = response.get("usage")
    tokens = usage.get("input_tokens") if isinstance(usage, dict) else None
    if type(tokens) is not int or tokens < 0:
        raise BenchmarkError("missing or invalid Jev input token count")
    return tokens


def _probabilities(response: dict) -> dict[str, float]:
    answers = response.get("answers")
    if response.get("model") != MODEL or not isinstance(answers, dict) or set(answers) != set(EMOTIONS):
        raise BenchmarkError("expected the pinned Jev model and six Noul answers")
    probs = {}
    for emotion in EMOTIONS:
        answer = answers[emotion]
        if not isinstance(answer, dict) or answer.get("type") != "noul":
            raise BenchmarkError("invalid Jev answer type")
        value = answer.get("noul")
        if type(value) not in (int, float) or not 0 <= value <= 1:
            raise BenchmarkError("invalid Jev probability")
        probs[emotion] = float(value)
    return probs


@contextmanager
def _ledger():
    path = data_dir() / "jev/ledger.sqlite3"
    path.parent.mkdir(parents=True, exist_ok=True)
    new = not path.exists()
    try:
        with closing(sqlite3.connect(path)) as db:
            if new:
                db.execute("""CREATE TABLE IF NOT EXISTS attempts (
                    id INTEGER PRIMARY KEY, digest TEXT NOT NULL, input_tokens INTEGER,
                    status INTEGER, latency_ms REAL, model TEXT, probs TEXT
                )""")
                db.execute("CREATE INDEX IF NOT EXISTS by_request ON attempts(digest)")
            yield db
    except sqlite3.Error:
        raise BenchmarkError("cannot read or update the Jev ledger, check it before resuming") from None


def _reserve(db: sqlite3.Connection, ceiling: Decimal, digest: str) -> int | Result:
    # Commit before sending. Even a crash leaves a full reservation for unknown usage.
    with db:
        db.execute("BEGIN IMMEDIATE")
        cached = db.execute(
            "SELECT probs, input_tokens, latency_ms FROM attempts WHERE digest=? AND probs IS NOT NULL",
            (digest,),
        ).fetchone()
        if cached:
            return Result(json.loads(cached[0]), cached[1], cached[2])
        tokens, = db.execute(
            "SELECT coalesce(sum(coalesce(input_tokens, ?)), 0) FROM attempts", (MAX_TOKENS,)
        ).fetchone()
        if (tokens + MAX_TOKENS) * USD_PER_TOKEN > ceiling:
            raise BenchmarkError(
                f"Jev ceiling ${ceiling} reached: ${tokens * USD_PER_TOKEN:f} spent or reserved, "
                f"next attempt needs up to ${MAX_TOKENS * USD_PER_TOKEN:f}"
            )
        return db.execute("INSERT INTO attempts(digest) VALUES (?)", (digest,)).lastrowid


def _delay(retry_after: str | None, retry: int) -> float:
    delay = min(0.5 * 2**retry, 5.0)
    if retry_after:
        try:
            seconds = float(retry_after)
        except ValueError:
            try:
                seconds = parsedate_to_datetime(retry_after).timestamp() - time.time()
            except (TypeError, ValueError, OverflowError, OSError):
                return delay
        delay = max(delay, seconds)
    return delay


class Client:
    def __init__(self, transport=send, *, ceiling: Decimal = MAX_USD):
        if not ceiling.is_finite() or not 0 <= ceiling <= MAX_USD:
            raise BenchmarkError(f"Jev ceiling must be between $0 and ${MAX_USD}")
        self.ceiling = ceiling
        self.transport = transport
        self.sheet = questions.load()

    def ledger(self) -> dict:
        with _ledger() as db:
            total, measured, tokens, successes = db.execute(
                "SELECT count(*), count(input_tokens), coalesce(sum(input_tokens), 0), count(probs) FROM attempts"
            ).fetchone()
        return {
            "attempts": total,
            "unsuccessful_or_pending": total - successes,
            "measured_usd": float(tokens * USD_PER_TOKEN),
            "reserved_usd": float((total - measured) * MAX_TOKENS * USD_PER_TOKEN),
        }

    def predict(self, text: str, *, repeat: bool = False) -> Result:
        key = os.environ.get("TYPESAFE_API_KEY", "").strip()
        if not key or not all("!" <= char <= "~" for char in key):
            raise BenchmarkError("missing or invalid TYPESAFE_API_KEY")
        body = json.dumps(request_body(text, self.sheet), ensure_ascii=False).encode()
        headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
        request = Request(ENDPOINT, body, headers, method="POST")
        with _ledger() as db:
            # A second cache slot keeps the repeat independent but resumable.
            digest = sha256_bytes(body) + (":repeat" if repeat else "")
            return self._predict(db, request, digest)

    def _predict(self, db: sqlite3.Connection, request: Request, digest: str) -> Result:
        deadline = time.monotonic() + 30.0
        for retry in range(3):
            attempt = _reserve(db, self.ceiling, digest)
            if isinstance(attempt, Result):
                return attempt
            start = time.monotonic()
            if start >= deadline:
                raise BenchmarkError("Jev retry budget exhausted")
            try:
                status, raw, retry_after = self.transport(request, min(10.0, deadline - start))
            except (OSError, HTTPException, ValueError):
                raise BenchmarkError("Jev transport failed, full token reservation retained") from None
            latency_ms = (time.monotonic() - start) * 1000
            with db:
                db.execute("UPDATE attempts SET status=?, latency_ms=? WHERE id=?", (status, latency_ms, attempt))
            if status == 200:
                break
            delay = _delay(retry_after, retry)
            transient = status in (408, 429) or 500 <= status <= 599
            if not transient or retry == 2 or time.monotonic() + delay >= deadline:
                raise BenchmarkError(f"Jev returned HTTP {status}")
            time.sleep(delay)
        try:
            response = json.loads(raw)
        except (ValueError, RecursionError):
            raise BenchmarkError("invalid Jev JSON response") from None
        if not isinstance(response, dict):
            raise BenchmarkError("expected a Jev response object")
        tokens = _tokens(response)
        with db:
            db.execute("UPDATE attempts SET input_tokens=? WHERE id=?", (tokens, attempt))
        probs = _probabilities(response)
        with db:
            db.execute(
                "UPDATE attempts SET model=?, probs=? WHERE id=?",
                (response["model"], json.dumps(probs), attempt),
            )
        return Result(probs, tokens, latency_ms)
