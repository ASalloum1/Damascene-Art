<?php

namespace App\ApiDocs;

use FilesystemIterator;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/**
 * The reference in a browser. Everything it loads comes from this server: the viewer is a file of this
 * repository, and the browser may not ask anybody else.
 */
final class ReferencePage
{
    private const VIEWER = 'resources/api-docs/vendor/redoc.standalone.js';

    public function page(): Response
    {
        $nonce = Str::random(32);

        return response()->view('api-docs', ['nonce' => $nonce])->header('Content-Security-Policy', implode('; ', [
            "default-src 'none'",
            "script-src 'self' 'nonce-$nonce'",
            "style-src 'unsafe-inline'",
            "img-src 'self' data:",
            "connect-src 'self'",
            "base-uri 'none'",
            "form-action 'none'",
            "frame-ancestors 'none'",
        ]));
    }

    public function document(ApiReference $reference): Response
    {
        // Reading all the code takes about 15 seconds, so the answer is kept until the code changes.
        $version = $this->version();
        $kept = Cache::store('file')->get('api-reference');
        if (($kept['version'] ?? null) !== $version) {
            if ((int) ini_get('max_execution_time') > 0) { // no limit in the console, where the tests run
                set_time_limit(180);
            }
            $kept = ['version' => $version, 'json' => $reference->json()];
            Cache::store('file')->forever('api-reference', $kept);
        }

        return response($kept['json'], 200, ['Content-Type' => 'application/json', 'Cache-Control' => 'no-store']);
    }

    public function viewer(): BinaryFileResponse
    {
        return response()->file(base_path(self::VIEWER), ['Content-Type' => 'text/javascript; charset=utf-8']);
    }

    /** Changes with everything that the document is read from. */
    public function version(): string
    {
        $newest = max(array_map(filemtime(...), [base_path('composer.lock'), base_path('bootstrap/app.php')]));
        $files = 2;
        foreach (['app', 'config', 'routes', 'database/migrations'] as $folder) {
            foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator(base_path($folder), FilesystemIterator::SKIP_DOTS)) as $file) {
                $newest = max($newest, $file->getMTime());
                $files++;
            }
        }

        // The columns come from the database, and running a migration changes no file.
        return "$newest $files ".DB::table('migrations')->max('id');
    }
}
