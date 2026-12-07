"""
Standalone script to ingest the knowledge base into ChromaDB.
Run it before starting the server, and with --force after editing the KB.

Usage:
    python scripts/ingest.py
    python scripts/ingest.py --kb-path /path/to/custom_kb.json
    python scripts/ingest.py --force  # Drop and rebuild the index
"""

import argparse
import logging
import os
import sys
import time

# Add parent dir to path so we can import app modules
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.config import settings  # noqa: E402
from app.embeddings import get_embedding_service  # noqa: E402

logger = logging.getLogger(__name__)


def main(argv=None, service=None):
    parser = argparse.ArgumentParser(description="Ingest KB into ChromaDB")
    parser.add_argument("--kb-path", default=settings.KB_FILE_PATH, help="Path to KB JSON file")
    parser.add_argument("--force", action="store_true", help="Drop the index and rebuild it")
    args = parser.parse_args(argv)

    if not os.path.exists(args.kb_path):
        logger.error("main: KB file not found: %s", args.kb_path)
        sys.exit(1)

    service = service or get_embedding_service()
    current_count = service.count()
    logger.info("Current documents in ChromaDB: %d", current_count)

    if current_count > 0 and not args.force:
        logger.info("KB already ingested. Use --force to re-ingest.")
        return

    start = time.time()
    service.ingest_knowledge_base(args.kb_path, force=args.force)
    logger.info("Done in %.1f seconds. Total documents: %d", time.time() - start, service.count())


if __name__ == "__main__":
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )
    main()
