"""Run Graphify's watcher with line-buffered output and metadata-change events."""

import argparse
from pathlib import Path
import sys

from graphify.watch import watch
import watchdog.observers
from watchdog.events import FileAttribEvent


def watch_project(root: Path) -> None:
    native_observer = watchdog.observers.Observer

    class MetadataObserver(native_observer):
        # Graphify (0.9.129+) passes its own read-only-event filter (upstream #5033)
        # only when `schedule` declares `event_filter`, and it watches each new
        # directory through the directory events in that filter. Extend the filter
        # rather than replace it, so `touch` and chmod still reach the watcher.
        def schedule(self, event_handler, path, recursive=False, event_filter=None, **kwargs):
            if event_filter is not None and FileAttribEvent not in event_filter:
                event_filter = [*event_filter, FileAttribEvent]
            return super().schedule(event_handler, path, recursive=recursive,
                                    event_filter=event_filter, **kwargs)

    if sys.platform == 'linux':
        watchdog.observers.Observer = MetadataObserver
    try:
        watch(root)
    finally:
        watchdog.observers.Observer = native_observer


if __name__ == '__main__':
    # Managed terminals may pipe stdout; publish startup and rebuild lines immediately.
    sys.stdout.reconfigure(line_buffering=True)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', nargs='?', default='.', type=Path)
    watch_project(parser.parse_args().root.resolve())
