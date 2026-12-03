"""Exercise the real watcher; retain the temporary tree and log for inspection."""

import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time
import unittest


NATIVE = '--native' in sys.argv
if NATIVE:
    sys.argv.remove('--native')
PROJECT = Path(__file__).resolve().parents[2]


class WatchTest(unittest.TestCase):
    def test_large_tree_and_automatic_updates(self):
        root = Path(tempfile.mkdtemp(prefix='graphify-watch-test-'))
        log_path = root.parent / (root.name + '.log')
        print(f'Artifacts: {root}, {log_path}', flush=True)
        # Recursive registration itself generates open/close events, even in an
        # idle dependency tree. More than half a default inotify queue exposes it.
        queued = Path('/proc/sys/fs/inotify/max_queued_events')
        count = int(queued.read_text()) // 2 + 1024 if queued.exists() else 100
        dependencies = root / 'node_modules'
        dependencies.mkdir()
        for index in range(count):
            (dependencies / str(index)).mkdir()
        source = root / 'source.py'
        source.write_text('def before_change():\n    return 1\n')
        env = os.environ.copy()
        env.pop('GRAPHIFY_OUT', None)
        env.pop('PYTHONUNBUFFERED', None)
        graphify = Path(sys.executable).with_name('graphify')
        subprocess.run([str(graphify), 'update', str(root)], cwd=root,
                       env=env, check=True, capture_output=True, timeout=60)
        command = ([str(graphify), 'watch', str(root)] if NATIVE else
                   [sys.executable, str(PROJECT / 'tools/graphify/watch.py'), str(root)])
        with log_path.open('w') as log:
            process = subprocess.Popen(command, cwd=root, env=env, stdout=log,
                                       stderr=subprocess.STDOUT, start_new_session=True)
            try:
                def wait_for(predicate, description, timeout=40):
                    deadline = time.monotonic() + timeout
                    while time.monotonic() < deadline:
                        text = log_path.read_text()
                        self.assertNotIn('queue overflowed', text.lower(), str(log_path))
                        self.assertIsNone(process.poll(), text)
                        if predicate():
                            return
                        time.sleep(0.2)
                    self.fail(f'Timed out waiting for {description}; see {log_path}')

                def has_symbol(label, source_file):
                    data = json.loads((root / 'graphify-out/graph.json').read_text())
                    return any(n.get('label') == label and n.get('source_file') == source_file
                               for n in data['nodes'])

                wait_for(lambda: 'Watching ' in log_path.read_text(), 'watcher startup')
                # Let queued startup events drain before the mutation checks.
                time.sleep(2)
                self.assertNotIn('queue overflowed', log_path.read_text().lower())
                source.write_text('def after_change():\n    return 2\n')
                wait_for(lambda: has_symbol('after_change()', 'source.py'), 'edited symbol')
                self.assertFalse(has_symbol('before_change()', 'source.py'))
                batches = log_path.read_text().count('file(s) changed')
                source.chmod(source.stat().st_mode ^ 0o100)
                wait_for(lambda: log_path.read_text().count('file(s) changed') > batches,
                         'metadata-only change notification', timeout=8)
                nested = root / 'new_section'
                nested.mkdir()
                (nested / 'new.py').write_text('def nested_symbol():\n    return 3\n')
                wait_for(lambda: has_symbol('nested_symbol()', 'new_section/new.py'),
                         'new directory and source')
                nested.rename(root / 'relocated_section')
                wait_for(lambda: has_symbol('nested_symbol()', 'relocated_section/new.py'),
                         'moved directory')
                self.assertFalse(has_symbol('nested_symbol()', 'new_section/new.py'))
            finally:
                if process.poll() is None:
                    os.killpg(process.pid, signal.SIGINT)
                process.wait(timeout=30)
        self.assertEqual(process.returncode, 0, log_path.read_text())
        self.assertNotIn('queue overflowed', log_path.read_text().lower())


if __name__ == '__main__':
    unittest.main()
