<?php

namespace Tests\Concerns;

/** Two people at the same moment: each request in a server process of its own, on one SQLite file. */
trait SendsRequestsFromProcesses
{
    /**
     * A second server process with its own connection. It is ready now, and sends the request after a line on its stdin.
     *
     * @param  array<string, string>  $files  the uploads, by field: the path of each
     */
    private function requestFromAnotherProcess(string $database, string $path, array $data, array $cookies, string $xsrf, array $env = [], array $files = [], string $method = 'POST'): array
    {
        $script = <<<'PHP'
require 'vendor/autoload.php';
[, $database, $path, $data, $cookies, $xsrf, $env, $files, $method] = $argv;
$env = json_decode($env, true) + ['APP_ENV' => 'testing', 'DB_CONNECTION' => 'sqlite', 'DB_DATABASE' => $database, 'DB_URL' => '', 'DB_BUSY_TIMEOUT' => '5000'];
foreach ($env as $name => $value) {
    putenv("$name=$value");
    $_ENV[$name] = $_SERVER[$name] = $value;
}
$app = require 'bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Http\Kernel::class);
$kernel->bootstrap();
fwrite(STDOUT, "ready\n");
fgets(STDIN);
$files = array_map(fn (string $file) => new Illuminate\Http\UploadedFile($file, basename($file), test: true), json_decode($files, true));
$request = Illuminate\Http\Request::create($path, $method, $files ? json_decode($data, true) : [], json_decode($cookies, true), $files, [
    'HTTP_ORIGIN' => 'http://localhost', 'HTTP_ACCEPT' => 'application/json',
    'HTTP_X_XSRF_TOKEN' => $xsrf, 'CONTENT_TYPE' => $files ? 'multipart/form-data' : 'application/json',
], $files ? null : $data);
$response = $kernel->handle($request);
fwrite(STDOUT, json_encode(['status' => $response->getStatusCode(), 'cookies' => count($response->headers->getCookies()), 'body' => json_decode((string) $response->getContent(), true)])."\n");
$kernel->terminate($request, $response);
PHP;
        $process = proc_open([PHP_BINARY, '-r', $script, $database, $path, json_encode($data), json_encode($cookies), $xsrf, json_encode($env), json_encode($files), $method], [
            0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w'],
        ], $pipes, base_path());
        $this->assertIsResource($process);
        $this->assertSame("ready\n", fgets($pipes[1]));

        return [$process, $pipes];
    }
}
