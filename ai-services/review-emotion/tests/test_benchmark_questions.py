"""The six yes/no questions: one source for the annotators, the tools, the guideline and Jev."""

import json
import re

import pytest

from review_emotion import EMOTIONS
from review_emotion.benchmark import questions
from review_emotion.benchmark.files import GUIDELINE_PATH, QUESTIONS_PATH

ARABIC = re.compile(r"[؀-ۿ]")


@pytest.fixture(scope="module")
def sheet():
    return json.loads(QUESTIONS_PATH.read_text(encoding="utf-8"))


def test_six_questions_in_emotion_order(sheet):
    assert sheet["emotions"] == list(EMOTIONS)
    assert [q["emotion"] for q in sheet["questions"]] == list(EMOTIONS)
    assert sheet["version"]


def test_each_question_follows_the_noul_writing_rules(sheet):
    for q in sheet["questions"]:
        text = q["instructions"]
        assert text.startswith("Does the writer of this review") and text.endswith("?"), q["emotion"]
        assert q["emotion"] in text  # one condition: this emotion
        # A high value must mean yes: no negated or inverted question.
        assert not re.search(r"\b(not|no|never|n't)\b", text), q["emotion"]
        assert q["criteria"]["true"].startswith("Yes") and q["criteria"]["false"].startswith("No")


def test_each_question_has_an_arabic_rendering_for_the_tools(sheet):
    for q in sheet["questions"]:
        for key in ("label", "question", "yes", "no"):
            assert ARABIC.search(q["ar"][key]), (q["emotion"], key)


def test_load_rejects_a_sheet_out_of_order(tmp_path, sheet):
    broken = dict(sheet, questions=list(reversed(sheet["questions"])))
    path = tmp_path / "questions.json"
    path.write_text(json.dumps(broken), encoding="utf-8")
    with pytest.raises(ValueError):
        questions.load(path)


def test_the_labelling_tool_embeds_the_current_questions():
    # labeling/questions.js is generated: python -m review_emotion.benchmark.questions --write-js
    assert questions.JS_PATH.read_text(encoding="utf-8") == questions.render_js(questions.load())


def test_the_guideline_quotes_every_question_verbatim(sheet):
    guideline = GUIDELINE_PATH.read_text(encoding="utf-8")
    for q in sheet["questions"]:
        assert q["instructions"] in guideline, q["emotion"]
        assert q["criteria"]["true"] in guideline, q["emotion"]
        assert q["criteria"]["false"] in guideline, q["emotion"]
