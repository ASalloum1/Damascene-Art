"""Offline contract checks for the Jev experiment. All data and credentials are synthetic."""

import json
import zipfile
from decimal import Decimal

import pytest

from review_emotion import EMOTIONS, corpora, jev, jev_client
from review_emotion.benchmark import files, questions


@pytest.fixture(autouse=True)
def experiment(tmp_path, monkeypatch):
    monkeypatch.setenv("REVIEW_EMOTION_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("REVIEW_EMOTION_MANIFEST", str(tmp_path / "manifest.json"))
    monkeypatch.setenv("TYPESAFE_API_KEY", " synthetic ")


def test_one_request_for_the_text_and_six_guideline_nouls():
    body = jev_client.request_body("نص تجريبي")
    assert body == {
        "model": "jev-1.14.0",
        "state": {"review": "نص تجريبي"},
        "questions": {
            q["emotion"]: {"type": "noul", "instructions": q["instructions"], "criteria": q["criteria"]}
            for q in questions.load()["questions"]
        },
    }


def reply(values=(0.1, 0.2, 0.3, 0.4, 0.5, 0.6), tokens=500):
    return {
        "model": "jev-1.14.0",
        "usage": {"input_tokens": tokens, "output_tokens": 700},
        "answers": {e: {"type": "noul", "noul": p} for e, p in zip(EMOTIONS, values)},
    }


class Stub:
    def __init__(self, *responses):
        self.responses = iter(responses)
        self.calls = []

    def __call__(self, request, timeout):
        self.calls.append(request)
        return next(self.responses)


def ok(**kwargs):
    return 200, json.dumps(reply(**kwargs)).encode(), None


def test_http_request_and_measured_probabilities():
    transport = Stub(ok())
    result = jev_client.Client(transport).predict("review")
    request, = transport.calls
    assert request.full_url == "https://api.typesafe.ai/v1/systemone"
    assert request.method == "POST"
    assert request.get_header("Authorization") == "Bearer synthetic"
    assert request.get_header("Content-type") == "application/json"
    assert json.loads(request.data) == jev_client.request_body("review")
    assert result.probs == {"joy": 0.1, "sadness": 0.2, "anger": 0.3, "fear": 0.4, "disgust": 0.5, "surprise": 0.6}
    assert result.input_tokens == 500
    assert result.latency_ms >= 0


@pytest.mark.parametrize("key", [None, "", "   ", "a b", "a\x01b", "é"])
def test_invalid_key_stops_before_transport(monkeypatch, key):
    transport = Stub(ok())
    client = jev_client.Client(transport)
    if key is None:
        monkeypatch.delenv("TYPESAFE_API_KEY")
    else:
        monkeypatch.setenv("TYPESAFE_API_KEY", key)
    with pytest.raises(files.BenchmarkError, match="TYPESAFE_API_KEY"):
        client.predict("private")
    assert transport.calls == []


@pytest.mark.parametrize("payload", [
    b"private", b"[]", {"model": "wrong"}, {"answers": {}}, {"usage": {}},
    *[{"usage": {"input_tokens": n}} for n in (None, -1, True, 1.2)],
    {"answers": {**reply()["answers"], "anger": {"type": "choice", "noul": 1}}},
    *[reply(values=[p] * 6) for p in (True, "0.5", None, -0.01, 1.01, float("nan"))],
])
def test_malformed_response_is_rejected_without_echoing_content(payload):
    raw = payload if isinstance(payload, bytes) else json.dumps({**reply(), **payload}).encode()
    with pytest.raises(files.BenchmarkError) as error:
        jev_client.Client(Stub((200, raw, None))).predict("private")
    assert "private" not in str(error.value)
    assert "synthetic" not in str(error.value)


def test_ceiling_reserves_one_full_request_and_remembers_spend_across_clients():
    transport = Stub(ok(tokens=500), ok())
    # 65,536 tokens fit exactly. After 500 billed tokens another full request cannot fit.
    limit = Decimal("0.002752512")
    jev_client.Client(transport, ceiling=limit).predict("one")
    with pytest.raises(files.BenchmarkError, match=r"ceiling.*0\.000021"):
        jev_client.Client(transport, ceiling=limit).predict("two")
    assert len(transport.calls) == 1
    # This limit admits precisely 500 billed tokens plus one reservation, ignoring outputs.
    jev_client.Client(transport, ceiling=Decimal("0.002773512")).predict("two")
    assert len(transport.calls) == 2


def test_cache_replays_original_measurements_without_spending_even_at_zero_ceiling(tmp_path):
    transport = Stub(ok())
    first = jev_client.Client(transport).predict("private review")
    replay = jev_client.Client(transport, ceiling=Decimal(0))
    assert replay.predict("private review") == first
    with pytest.raises(files.BenchmarkError, match="ceiling"):
        replay.predict("other review")
    assert len(transport.calls) == 1
    for path in (tmp_path / "jev").iterdir():
        assert b"private review" not in path.read_bytes()
        assert b"synthetic" not in path.read_bytes()


@pytest.mark.parametrize("status", [408, 429, 500, 529, 599])
def test_retry_after_backoff_and_two_retry_cap(status, monkeypatch):
    waits = []
    monkeypatch.setattr("time.sleep", waits.append)
    transport = Stub((status, b"", "2"), (status, b"", None), (status, b"", None), ok())
    with pytest.raises(files.BenchmarkError, match=f"HTTP {status}"):
        jev_client.Client(transport).predict("retry")
    assert waits == [2, 1]
    assert len(transport.calls) == 3
    # Unknown usage reserves the full 64k on all three attempts.
    with pytest.raises(files.BenchmarkError, match="ceiling"):
        jev_client.Client(transport, ceiling=Decimal("0.010")).predict("retry")
    assert len(transport.calls) == 3


def test_transport_error_is_redacted_and_unmeasured_attempt_stays_reserved():
    def disconnected(request, timeout):
        raise OSError("private synthetic")

    with pytest.raises(files.BenchmarkError, match="transport") as error:
        jev_client.Client(disconnected).predict("private")
    assert "private" not in str(error.value)
    assert "synthetic" not in str(error.value)
    with pytest.raises(files.BenchmarkError, match="ceiling"):
        jev_client.Client(Stub(), ceiling=Decimal("0.005")).predict("private")


@pytest.mark.parametrize("value", ["5.00000000000000001", "Infinity", "NaN", "-1"])
def test_ceiling_flag_cannot_raise_or_disable_the_hard_limit(value, capsys):
    transport = Stub()
    assert jev.main(["dev", "--ceiling", value], transport=transport) == 2
    assert "ceiling" in capsys.readouterr().err
    assert transport.calls == []


@pytest.mark.parametrize("command", ["dev", "semeval"])
def test_missing_dev_freeze_refuses_before_reading_data_or_sending(command, capsys):
    transport = Stub()
    assert jev.main([command], transport=transport) == 2
    assert "dev split is not frozen" in capsys.readouterr().err
    assert transport.calls == []


def freeze_dev():
    gold = files.split_dir("dev") / "gold.jsonl"
    files.write_jsonl(gold, [
        {
            "id": f"dev-{lang}", "language": lang, "split": "dev", "text": f"private-{lang}",
            "source": "product_review", "stars": 2, "generator": "fixture",
            "labels": {e: int(e == emotion) for e in EMOTIONS},
            "edge_cases": ["star_text_conflict"] if lang == "syr" else [],
        }
        for lang, emotion in [("syr", "joy"), ("msa", "anger"), ("en", None)]
    ])
    files.save_manifest({"splits": {"dev": {
        "frozen_at": "2026-12-10", "gold_sha256": files.sha256_file(gold),
        "questions": {"sha256": files.sha256_file(files.QUESTIONS_PATH)},
        "guideline": {"sha256": files.sha256_file(files.GUIDELINE_PATH)},
    }}})
    return gold


def test_changed_dev_gold_stops_before_transport(capsys):
    gold = freeze_dev()
    gold.write_bytes(gold.read_bytes() + b"\n")
    transport = Stub()
    assert jev.main(["dev"], transport=transport) == 2
    assert "sha256" in capsys.readouterr().err
    assert transport.calls == []


def dev_responses():
    return [
        ok(values=(0.4, 0, 0, 0, 0, 0), tokens=400),
        ok(values=(0, 0, 0.8, 0, 0, 0), tokens=500),
        ok(values=(0, 0, 0, 0, 0, 0), tokens=600),
        ok(values=(0.3, 0, 0, 0, 0, 0), tokens=700),
    ]


def test_dev_report_tunes_scores_and_writes_only_aggregate_or_id_probability_data(tmp_path, capsys, monkeypatch):
    freeze_dev()
    transport = Stub(*dev_responses())
    now = 0.0
    monkeypatch.setattr("time.monotonic", lambda: now)

    def timed(request, timeout):
        nonlocal now
        now += 0.1 * (len(transport.calls) + 1)
        return transport(request, timeout)

    assert jev.main(["dev"], transport=timed) == 0
    output = capsys.readouterr().out
    assert "private" not in output and "dev-syr" not in output and "synthetic" not in output
    report = json.loads(output)
    assert report == json.loads((tmp_path / "jev/dev.json").read_text())
    assert report["thresholds"]["joy"] == 0.4
    assert report["overall"]["macro_f1"] == 1
    assert report["overall"]["neutral"]["accuracy_on_gold_neutral"] == 1
    assert report["per_language"]["syr"]["macro_f1"] == report["per_language"]["msa"]["macro_f1"] == 1
    assert report["per_language"]["en"]["macro_f1"] is None
    assert report["overall"]["brier"]["mean"] == pytest.approx(0.40 / 18)
    assert report["overall"]["ece"]["mean"] == pytest.approx(0.80 / 18)
    assert report["latency_ms"] == pytest.approx({"p50": 200, "p95": 290})
    assert report["input_tokens"] == 1500
    assert report["usd_per_1000"] == pytest.approx(0.021)
    predictions = files.read_jsonl(tmp_path / "predictions/jev-ekman6.dev.jsonl")
    assert len(predictions) == 3 and all(set(row) == {"id", "probs"} for row in predictions)
    assert predictions[0]["id"] == "dev-syr" and predictions[0]["probs"]["joy"] == 0.4
    assert json.loads((tmp_path / "models/jev-ekman6.thresholds.json").read_text()) == report["thresholds"]


def test_repeat_shares_ceiling_resumes_and_replays_both_answers(capsys):
    freeze_dev()
    transport = Stub(*dev_responses())
    # Three first passes fit. The repeat would put the reservation over budget.
    assert jev.main(["dev", "--ceiling", "0.0028"], transport=transport) == 2
    assert "ceiling" in capsys.readouterr().err
    assert len(transport.calls) == 3
    assert jev.main(["dev"], transport=transport) == 0
    report = json.loads(capsys.readouterr().out)
    assert len(transport.calls) == 4 and transport.calls[0].data == transport.calls[3].data
    assert report["consistency"] == {
        "target": 30, "n": 1, "input_tokens": 700, "flipped_reviews": 1,
        "review_flip_rate": 1, "label_flip_rate": 1 / 6,
    }
    assert report["ledger"]["measured_usd"] == pytest.approx(0.0000924)
    assert jev.main(["dev", "--ceiling", "0"], transport=transport) == 0
    replay = json.loads(capsys.readouterr().out)
    assert replay["consistency"] == report["consistency"]
    assert replay["ledger"] == report["ledger"]
    assert len(transport.calls) == 4


def test_semeval_needs_a_matching_completed_dev_run_before_any_call(capsys):
    freeze_dev()
    transport = Stub()
    assert jev.main(["semeval"], transport=transport) == 2
    assert "dev" in capsys.readouterr().err
    assert jev.main(["dev"], transport=Stub(*dev_responses())) == 0
    capsys.readouterr()
    manifest = files.load_manifest()
    manifest["splits"]["dev"]["gold_sha256"] = "0" * 64
    files.save_manifest(manifest)
    assert jev.main(["semeval"], transport=transport) == 2
    assert "dev" in capsys.readouterr().err
    assert transport.calls == []


def test_semeval_uses_public_ekman_test_and_dev_thresholds_without_retuning(tmp_path, monkeypatch, capsys):
    freeze_dev()
    assert jev.main(["dev"], transport=Stub(*dev_responses())) == 0
    capsys.readouterr()
    archive = corpora.corpora_dir() / corpora.SEMEVAL_ZIP
    archive.parent.mkdir(parents=True)
    header = "\t".join(["ID", "Tweet", *corpora.SEMEVAL_LABELS]) + "\n"
    with zipfile.ZipFile(archive, "w") as data:
        data.writestr("SemEval2018-Task1-all-data/Arabic/E-c/2018-E-c-Ar-test-gold.txt", header +
                      "ar1\tprivate ar\t0\t0\t0\t0\t0\t1\t0\t0\t0\t0\t0\n"
                      "ar2\tdrop trust\t0\t0\t0\t0\t0\t0\t0\t0\t0\t0\t1\n")
        data.writestr("SemEval2018-Task1-all-data/English/E-c/2018-E-c-En-test-gold.txt", header +
                      "en1\tprivate en\t0\t0\t0\t0\t0\t0\t0\t0\t0\t0\t0\n")
    monkeypatch.setattr(corpora, "SEMEVAL_SHA256", files.sha256_file(archive))
    transport = Stub(ok(values=(0.35, 0, 0, 0, 0, 0)), ok(values=(0,) * 6))
    assert jev.main(["semeval"], transport=transport) == 0
    assert len(transport.calls) == 2
    output = capsys.readouterr().out
    assert "private" not in output
    report = json.loads(output)
    assert report == json.loads((tmp_path / "jev/semeval.json").read_text())
    assert report["n"] == 2 and report["thresholds"]["joy"] == 0.4
    assert report["per_language"]["ar"]["macro_f1"] == 0
    assert report["per_language"]["en"]["neutral"]["gold"] == 1
    assert report["ledger"]["attempts"] == 6
    assert len(files.read_jsonl(tmp_path / "predictions/jev-ekman6.semeval.jsonl")) == 2


def test_logged_question_change_cannot_recalibrate_jev(tmp_path, monkeypatch, capsys):
    freeze_dev()
    manifest = files.load_manifest()
    manifest["splits"]["dev"]["questions"]["sha256"] = "0" * 64
    files.save_manifest(manifest)
    changelog = tmp_path / "changes.md"
    changelog.write_text(files.sha256_file(files.QUESTIONS_PATH))
    monkeypatch.setattr(files, "CHANGELOG_PATH", changelog)
    transport = Stub(*dev_responses())
    assert jev.main(["dev"], transport=transport) == 2
    assert "questions" in capsys.readouterr().err
    assert transport.calls == []


def test_jev_shares_arabic_normalisation_and_lowercasing_before_hashing():
    transport = Stub(ok())
    client = jev_client.Client(transport)
    result = client.predict("أحـلى قطعة ABC")
    assert json.loads(transport.calls[0].data)["state"] == {"review": "احلي قطعه abc"}
    assert client.predict("احلي قطعه abc") == result
    assert len(transport.calls) == 1


def test_cli_refuses_in_checkout_data_before_writing_predictions(tmp_path, monkeypatch, capsys):
    freeze_dev()
    monkeypatch.setattr(files, "REPO_ROOT", tmp_path)
    transport = Stub(*dev_responses())
    assert jev.main(["dev"], transport=transport) == 2
    assert "outside" in capsys.readouterr().err
    assert transport.calls == [] and not (tmp_path / "jev").exists()


@pytest.mark.parametrize("damaged", [b"", b"invalid ledger"])
def test_damaged_ledger_does_not_restart_the_budget(tmp_path, capsys, damaged):
    freeze_dev()
    ledger = tmp_path / "jev/ledger.sqlite3"
    ledger.parent.mkdir()
    ledger.write_bytes(damaged)
    transport = Stub(*dev_responses())
    assert jev.main(["dev"], transport=transport) == 2
    assert "ledger" in capsys.readouterr().err
    assert transport.calls == []


def freeze_test():
    gold = files.split_dir("test") / "gold.jsonl"
    rows = files.read_jsonl(files.split_dir("dev") / "gold.jsonl")
    files.write_jsonl(gold, [
        {**row, "id": row["id"].replace("dev", "test"), "split": "test", "text": f"{row['text']}-test"} for row in rows
    ])
    manifest = files.load_manifest()
    manifest["splits"]["test"] = {"frozen_at": "2026-12-22", "gold_sha256": files.sha256_file(gold)}
    files.save_manifest(manifest)


def test_benchmark_test_needs_its_freeze_and_a_completed_dev_run_before_any_call(capsys):
    freeze_dev()
    transport = Stub()
    assert jev.main(["test"], transport=transport) == 2
    assert "dev" in capsys.readouterr().err
    assert jev.main(["dev"], transport=Stub(*dev_responses())) == 0
    capsys.readouterr()
    assert jev.main(["test"], transport=transport) == 2
    assert "test" in capsys.readouterr().err
    assert transport.calls == []


def test_benchmark_test_scores_with_the_dev_thresholds_and_never_rewrites_them(tmp_path, capsys):
    freeze_dev()
    assert jev.main(["dev"], transport=Stub(*dev_responses())) == 0
    capsys.readouterr()
    freeze_test()
    thresholds = (tmp_path / "models/jev-ekman6.thresholds.json").read_bytes()
    # joy at 0.35 is under dev's 0.4 cut: tuning on test would turn this miss into a hit.
    transport = Stub(ok(values=(0.35, 0, 0, 0, 0, 0)), ok(values=(0, 0, 0.9, 0, 0, 0)), ok(values=(0,) * 6))
    assert jev.main(["test"], transport=transport) == 0
    output = capsys.readouterr().out
    assert "private" not in output and "test-syr" not in output
    report = json.loads(output)
    assert report == json.loads((tmp_path / "jev/test.json").read_text())
    assert report["thresholds"]["joy"] == 0.4 and report["overall"]["per_label"]["joy"]["recall"] == 0
    assert report["per_edge_case"]["star_text_conflict"]["n"] == 1
    assert report["test_sha256"] == files.load_manifest()["splits"]["test"]["gold_sha256"]
    assert len(transport.calls) == 3
    assert (tmp_path / "models/jev-ekman6.thresholds.json").read_bytes() == thresholds
    assert len(files.read_jsonl(tmp_path / "predictions/jev-ekman6.test.jsonl")) == 3
