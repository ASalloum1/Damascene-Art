"""Jev System One client for the offline review-emotion experiment."""

from review_emotion.benchmark import questions

MODEL = "jev-1.14.0"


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
