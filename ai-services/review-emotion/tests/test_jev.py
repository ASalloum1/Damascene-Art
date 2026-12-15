"""Offline contract checks for the Jev experiment. All data and credentials are synthetic."""

import json

import pytest

from review_emotion import EMOTIONS, jev_client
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
