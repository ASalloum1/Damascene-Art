<?php

namespace Tests\Concerns;

/** Two people at the same moment: each request in a server process of its own, on one SQLite file. */
trait SendsRequestsFromProcesses
{
    /** A second server process with its own connection. It is ready now, and sends the request after a line on its stdin. */
    private function requestFromAnotherProcess(string $database, string $path, array $data, array $cookies, string $xsrf, array $env = []): array
    {
        $script = <<<'PHP'
require 'vendor/autoload.php';
[, $database, $path, $data, $cookies, $xsrf, $env] = $argv;
$env = ['APP_ENV' => 'testing', 'DB_CONNECTION' => 'sqlite', 'DB_DATABASE' => $database, 'DB_URL' => '', 'DB_BUSY_TIMEOUT' => '50'] + json_decode($env, true);
foreach ($env as $name => $value) {
    putenv("$name=$value");
    $_ENV[$name] = $_SERVER[$name] = $value;
}
$app = require 'bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
$kernel->bootstrap();
fwrite(STDOUT, "ready\n");
fgets(STDIN);
$request = Illuminate\Http\Request::create($path, 'POST', [], json_decode($cookies, true), [], [
    'HTTP_ORIGIN' => 'http://localhost', 'HTTP_ACCEPT' => 'application/json',
    'HTTP_X_XSRF_TOKEN' => $xsrf, 'CONTENT_TYPE' => 'application/json',
], $data);
$response = $kernel->handle($request);
fwrite(STDOUT, json_encode(['status' => $response->getStatusCode(), 'cookies' => count($response->headers->getCookies()), 'body' => json_decode((string) $response->getContent(), true)])."\n");
$kernel->terminate($request, $response);
PHP;
        $process = proc_open([PHP_BINARY, '-r', $script, $database, $path, json_encode($data), json_encode($cookies), $xsrf, json_encode($env)], [
            0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w'],
        ], $pipes, base_path());
        $this->assertIsResource($process);
        $this->assertSame("ready\n", fgets($pipes[1]));

        return [$process, $pipes];
    }
}
