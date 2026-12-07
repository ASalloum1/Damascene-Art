import json
import logging
from functools import lru_cache

from app.config import settings

# chromadb 0.6.x still invokes posthog with a broken signature even when
# telemetry is disabled, producing harmless "Failed to send telemetry event"
# log noise on every client/collection/query call. Silence that one logger.
logging.getLogger("chromadb.telemetry.product.posthog").setLevel(logging.CRITICAL)

logger = logging.getLogger(__name__)


class EmbeddingService:
    """Embeds text and stores/searches the KB in a ChromaDB collection.

    The encoder (a SentenceTransformer) and the ChromaDB client are loaded
    lazily, so importing this module stays cheap. Tests pass fakes instead.
    """

    def __init__(self, encoder=None, client=None):
        if encoder is None:
            from sentence_transformers import SentenceTransformer

            logger.info("EmbeddingService: loading embedding model %s", settings.EMBEDDING_MODEL)
            encoder = SentenceTransformer(settings.EMBEDDING_MODEL)
        if client is None:
            import chromadb
            from chromadb.config import Settings as ChromaSettings

            client = chromadb.PersistentClient(
                path=settings.CHROMA_DB_PATH,
                settings=ChromaSettings(anonymized_telemetry=False),
            )

        self.model = encoder
        self.client = client
        self.collection = self._open_collection()
        logger.info(
            "EmbeddingService: collection '%s' ready with %d documents",
            settings.COLLECTION_NAME,
            self.collection.count(),
        )

    def _open_collection(self):
        return self.client.get_or_create_collection(
            name=settings.COLLECTION_NAME,
            metadata={"hnsw:space": "cosine"},
        )

    def count(self) -> int:
        return self.collection.count()

    def embed_query(self, text: str) -> list[float]:
        """Embed a user query using the e5 'query:' prefix."""
        return self.model.encode(f"query: {text}", normalize_embeddings=True).tolist()

    def embed_passage(self, text: str) -> list[float]:
        """Embed a KB passage using the e5 'passage:' prefix."""
        return self.model.encode(f"passage: {text}", normalize_embeddings=True).tolist()

    def search(self, query: str, top_k: int = None) -> list[dict]:
        """Search the vector DB for relevant QA pairs."""
        if top_k is None:
            top_k = settings.TOP_K

        if self.collection.count() == 0:
            return []

        results = self.collection.query(
            query_embeddings=[self.embed_query(query)],
            n_results=top_k,
        )

        contexts = []
        if results and results["metadatas"]:
            for meta, distance in zip(results["metadatas"][0], results["distances"][0]):
                contexts.append({
                    "question_ar": meta.get("question_ar", ""),
                    "answer_ar": meta.get("answer_ar", ""),
                    "question_en": meta.get("question_en", ""),
                    "answer_en": meta.get("answer_en", ""),
                    "category": meta.get("category", ""),
                    "similarity": round(1 - distance, 3),
                })

        return contexts

    def ingest_knowledge_base(self, kb_path: str = None, force: bool = False):
        """Load the KB JSON into ChromaDB.

        Without `force`, an index that already holds as many documents as the
        KB is kept. With `force`, the collection is dropped and rebuilt, so an
        edited KB of the same size is re-indexed.
        """
        if kb_path is None:
            kb_path = settings.KB_FILE_PATH

        with open(kb_path, "r", encoding="utf-8") as f:
            kb_data = json.load(f)

        current = self.collection.count()
        if not force and current >= len(kb_data):
            logger.info("EmbeddingService.ingest_knowledge_base: %d documents already indexed, skipping", current)
            return

        if current > 0:
            logger.info("EmbeddingService.ingest_knowledge_base: clearing %d documents for re-ingestion", current)
            self.client.delete_collection(settings.COLLECTION_NAME)
            self.collection = self._open_collection()

        logger.info("EmbeddingService.ingest_knowledge_base: ingesting %d QA pairs", len(kb_data))

        batch_size = 64
        for i in range(0, len(kb_data), batch_size):
            batch = kb_data[i : i + batch_size]

            ids, documents, embeddings, metadatas = [], [], [], []
            for item in batch:
                # Combine both languages for bilingual search
                combined = (
                    f"{item['question_ar']} {item['answer_ar']} "
                    f"{item['question_en']} {item['answer_en']}"
                )
                ids.append(item["id"])
                documents.append(combined)
                embeddings.append(self.embed_passage(combined))
                metadatas.append({
                    "category": item["category"],
                    "question_ar": item["question_ar"],
                    "answer_ar": item["answer_ar"],
                    "question_en": item["question_en"],
                    "answer_en": item["answer_en"],
                    "tags": ",".join(item.get("tags", [])),
                })

            self.collection.add(ids=ids, documents=documents, embeddings=embeddings, metadatas=metadatas)
            logger.info("Ingested %d/%d", min(i + batch_size, len(kb_data)), len(kb_data))

        logger.info("Ingestion complete. Total documents: %d", self.collection.count())


@lru_cache(maxsize=1)
def get_embedding_service() -> EmbeddingService:
    """The process-wide service, built on first use (loads the model)."""
    return EmbeddingService()
