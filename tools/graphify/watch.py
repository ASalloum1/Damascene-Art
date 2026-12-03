"""Run Graphify's watcher without subscribing to read-only inotify events."""

import argparse
from pathlib import Path
import sys

from graphify.watch import watch
import watchdog.observers
from watchdog.events import (
    FileAttribEvent,
    FileClosedEvent,
    FileCreatedEvent,
    FileDeletedEvent,
    FileModifiedEvent,
    FileMovedEvent,
)


def watch_project(root: Path) -> None:
    native_observer = watchdog.observers.Observer

    class MutationObserver(native_observer):
        def schedule(self, event_handler, path, **kwargs):
            # Filtering in the handler is too late: recursive registration alone
            # can fill the kernel queue with its own directory open/close events.
            if kwargs.get('event_filter') is None:
                kwargs['event_filter'] = [FileAttribEvent, FileCreatedEvent, FileDeletedEvent,
                                          FileModifiedEvent, FileMovedEvent,
                                          FileClosedEvent]
            return super().schedule(event_handler, path, **kwargs)

    if sys.platform == 'linux':
        watchdog.observers.Observer = MutationObserver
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
