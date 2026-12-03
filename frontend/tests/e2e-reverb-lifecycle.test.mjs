import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const appDir = process.cwd();
const backendDir = path.resolve(appDir, '../../backend');
const { ManagedProcess } = await import(pathToFileURL(path.join(appDir, 'node_modules/e2e/dist/run/managed-process.js')));

async function handshake(port) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/app/damascene-e2e-key?protocol=7&client=lifecycle-test&version=1`);
  try {
    const message = await Promise.race([
      new Promise((resolve, reject) => {
        socket.addEventListener('message', event => resolve(JSON.parse(event.data)), { once: true });
        socket.addEventListener('error', () => reject(new Error('Reverb WebSocket handshake failed')), { once: true });
      }),
      new Promise((_, reject) => {
        const timer = setTimeout(() => reject(new Error('Reverb WebSocket handshake timed out')), 5000);
        timer.unref();
      }),
    ]);
    assert.equal(message.event, 'pusher:connection_established');
  } finally {
    socket.close();
  }
}

test('original Reverb survives application SQLite locks with shared run-isolated cache', { timeout: 180_000, skip: process.platform !== 'linux' }, async () => {
  const heldLockMs = Number(process.env.E2E_REVERB_LOCK_MS || 11_000);
  assert.ok(heldLockMs >= 11_000 && heldLockMs <= 125_000);
  const id = randomUUID();
  const database = path.join(tmpdir(), `damascene-reverb-lifecycle-${id}.sqlite`);
  const log = path.join(appDir, '.e2e/logs', `reverb-lifecycle-${id}.log`);
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const readyPath = path.basename(appDir) === 'store-manager-dashboard' ? '/__e2e/ready' : '/';
  const managed = new ManagedProcess('Reverb lifecycle regression', {
    executable: process.execPath,
    args: ['scripts/e2e-stack.js'],
    env: { PORT: String(port), E2E_DATABASE_PATH: database, CACHE_STORE: 'database' },
    startupTimeout: 60_000,
    log,
  }, appDir, { readyUrl: `http://127.0.0.1:${port}${readyPath}` }, { ci: true });
  let lock;
  try {
    await managed.start();
    const output = await readFile(log, 'utf8');
    const reverbPort = Number(output.match(/reverb ready at http:\/\/127\.0\.0\.1:(\d+)/)?.[1]);
    assert.ok(reverbPort, 'stack must publish its actual Reverb port');
    const processLine = execFileSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' }).split('\n')
      .find(line => line.includes('php artisan reverb:start ') && line.includes(`--port=${reverbPort}`));
    assert.ok(processLine, 'original Reverb process must be identifiable');
    const reverbPid = Number(processLine.trim().split(/\s+/)[0]);
    const environment = Object.fromEntries((await readFile(`/proc/${reverbPid}/environ`, 'utf8')).split('\0')
      .filter(Boolean).map(entry => { const split = entry.indexOf('='); return [entry.slice(0, split), entry.slice(split + 1)]; }));
    const php = script => execFileSync('php', ['-r', `require 'vendor/autoload.php'; $app=require 'bootstrap/app.php'; $app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap(); ${script}`],
      { cwd: backendDir, env: environment, encoding: 'utf8' });
    const key = `lifecycle-${id}`;
    php(`Illuminate\\Support\\Facades\\Cache::put('${key}', 'shared', 60);`);
    assert.equal(php(`echo Illuminate\\Support\\Facades\\Cache::get('${key}');`), 'shared');
    await handshake(reverbPort);

    // A rollback-journal exclusive lock also blocks readers, including Reverb's restart poll.
    lock = spawn('php', ['-r', '$db=new PDO("sqlite:".$argv[1]); $db->exec("BEGIN EXCLUSIVE"); echo "locked\\n"; fflush(STDOUT); fgets(STDIN); $db->exec("ROLLBACK");', database],
      { stdio: ['pipe', 'pipe', 'pipe'] });
    await once(lock.stdout, 'data');
    assert.equal(lock.exitCode, null);
    // Cross two real five-second restart-cache polling intervals while the database stays locked.
    await new Promise(resolve => setTimeout(resolve, heldLockMs));
    assert.doesNotThrow(() => process.kill(reverbPid, 0), 'the original Reverb process must still be alive');
    await handshake(reverbPort);
    assert.equal((await fetch(`http://127.0.0.1:${port}${readyPath}`)).status, path.basename(appDir) === 'store-manager-dashboard' ? 204 : 200);
    assert.equal(environment.CACHE_STORE, 'file');
    assert.equal(environment.CACHE_FILE_PATH, `${database}.cache`);
    const resolved = JSON.parse(php('echo json_encode([config("cache.default"),config("cache.stores.file.path"),config("cache.stores.file.lock_path")]);'));
    assert.deepEqual(resolved, ['file', `${database}.cache`, `${database}.cache`]);
    console.log(JSON.stringify({ app: path.basename(appDir), database, cache: resolved, originalReverbPid: reverbPid, heldLockMs, log }));
  } finally {
    if (lock && lock.exitCode === null) {
      lock.stdin.end('\n');
      await once(lock, 'exit');
    }
    await managed.stop();
  }
});
