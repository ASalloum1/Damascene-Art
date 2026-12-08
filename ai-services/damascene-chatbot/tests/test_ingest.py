import json

from scripts import ingest as ingest_script


def write_kb(path, answer_en="Cash on delivery only."):
    entries = [
        {
            "id": f"T-{index}",
            "category": "orders_and_payment",
            "question_ar": "كيف أدفع؟",
            "answer_ar": "الدفع عند الاستلام.",
            "question_en": "How do I pay?",
            "answer_en": answer_en if index == 0 else "Other answer.",
            "tags": ["payment"],
        }
        for index in range(3)
    ]
    path.write_text(json.dumps(entries, ensure_ascii=False), encoding="utf-8")
    return path


def stored_answer(service, row_id="T-0"):
    return service.collection.rows[row_id]["metadata"]["answer_en"]


def test_ingest_indexes_every_entry(tmp_path, embedding_service_factory):
    kb = write_kb(tmp_path / "kb.json")
    service = embedding_service_factory()

    service.ingest_knowledge_base(str(kb))

    assert service.count() == 3
    assert stored_answer(service) == "Cash on delivery only."


def test_ingest_without_force_skips_an_index_of_the_same_size(tmp_path, embedding_service_factory):
    kb = write_kb(tmp_path / "kb.json")
    service = embedding_service_factory()
    service.ingest_knowledge_base(str(kb))

    write_kb(kb, answer_en="Edited answer.")
    service.ingest_knowledge_base(str(kb))

    assert stored_answer(service) == "Cash on delivery only."


def test_force_reindexes_an_edited_kb_of_the_same_size(tmp_path, embedding_service_factory):
    kb = write_kb(tmp_path / "kb.json")
    service = embedding_service_factory()
    service.ingest_knowledge_base(str(kb))

    write_kb(kb, answer_en="Edited answer.")
    service.ingest_knowledge_base(str(kb), force=True)

    assert service.count() == 3
    assert stored_answer(service) == "Edited answer."


def test_ingest_script_force_flag_rebuilds_the_index(tmp_path, embedding_service_factory):
    kb = write_kb(tmp_path / "kb.json")
    service = embedding_service_factory()
    ingest_script.main(["--kb-path", str(kb)], service=service)

    write_kb(kb, answer_en="Edited answer.")
    ingest_script.main(["--kb-path", str(kb)], service=service)
    assert stored_answer(service) == "Cash on delivery only."

    ingest_script.main(["--kb-path", str(kb), "--force"], service=service)
    assert stored_answer(service) == "Edited answer."
