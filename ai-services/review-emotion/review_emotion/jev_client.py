"""Jev System One client for the offline review-emotion experiment."""

import json
import os
import sqlite3
import time
from contextlib import closing
from dataclasses import dataclass
from decimal import Decimal
from http.client import HTTPSConnection
from urllib.request import Request

from review_emotion import EMOTIONS
from review_emotion.benchmark import questions
from review_emotion.benchmark.files import BenchmarkError, data_dir, sha256_bytes

MODEL = "jev-1.14.0"
ENDPOINT = "https://api.typesafe.ai/v1/systemone"
MAX_USD = Decimal("5")
USD_PER_TOKEN = Decimal("0.042") / 1_000_000
MAX_TOKENS = 65_536  # Interpret the documented 64k request limit conservatively.


def request_body(text: str) -> dict:
    return {
        "model": MODEL,
        "state": {"review": text},
        "questions": {
            q["emotion"]: {
                "type": "noul",
                "instructions": q["instructions"],
                "criteria": q["criteria"],
            }
            for q in questions.load()["questions"]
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
    answers = response.get("nouls")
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


def _reserve(db: sqlite3.Connection, ceiling: Decimal, digest: str) -> int | Result:
    # Commit before sending. Even a crash leaves a full reservation for unknown usage.
    with db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("""CREATE TABLE IF NOT EXISTS attempts (
            id INTEGER PRIMARY KEY, digest TEXT NOT NULL, input_tokens INTEGER,
            latency_ms REAL, model TEXT, probs TEXT
        )""")
        db.execute("CREATE INDEX IF NOT EXISTS by_request ON attempts(digest)")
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


class Client:
    def __init__(self, transport=send, *, ceiling: Decimal = MAX_USD):
        if not ceiling.is_finite() or not 0 <= ceiling <= MAX_USD:
            raise BenchmarkError(f"Jev ceiling must be between $0 and ${MAX_USD}")
        self.ceiling = ceiling
        self.transport = transport

    def predict(self, text: str) -> Result:
        key = os.environ.get("TYPESAFE_API_KEY", "").strip()
        if not key or not all("!" <= char <= "~" for char in key):
            raise BenchmarkError("missing or invalid TYPESAFE_API_KEY")
        body = json.dumps(request_body(text), ensure_ascii=False).encode()
        headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
        request = Request(ENDPOINT, body, headers, method="POST")
        folder = data_dir() / "jev"
        folder.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(folder / "ledger.sqlite3")) as db:
            return self._attempt(db, request)

    def _attempt(self, db: sqlite3.Connection, request: Request) -> Result:
        attempt = _reserve(db, self.ceiling, sha256_bytes(request.data))
        if isinstance(attempt, Result):
            return attempt
        start = time.monotonic()
        status, raw, _ = self.transport(request, 10.0)
        latency_ms = (time.monotonic() - start) * 1000
        if status != 200:
            raise BenchmarkError(f"Jev returned HTTP {status}")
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
                "UPDATE attempts SET latency_ms=?, model=?, probs=? WHERE id=?",
                (latency_ms, response["model"], json.dumps(probs), attempt),
            )
        return Result(probs, tokens, latency_ms)
