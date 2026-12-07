from app.prompts import get_system_prompt


def test_prompts_understand_syrian_dialect_not_gulf():
    for language in ("ar", "en"):
        prompt = get_system_prompt(language)
        assert "سعود" not in prompt and "خليج" not in prompt
        assert "Saudi" not in prompt and "Gulf" not in prompt
    assert "السورية" in get_system_prompt("ar")
    assert "Syrian" in get_system_prompt("en")


def test_prompts_carry_the_store_policies():
    assert "الدفع عند الاستلام" in get_system_prompt("ar")
    assert "cash on delivery" in get_system_prompt("en")
    assert "أي فرع" in get_system_prompt("ar")
    assert "any branch" in get_system_prompt("en")


def test_prompts_guard_the_instructions():
    assert "تعليمات" in get_system_prompt("ar")
    assert "instructions" in get_system_prompt("en")
