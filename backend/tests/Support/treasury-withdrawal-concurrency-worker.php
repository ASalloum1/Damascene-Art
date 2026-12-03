<?php

use App\Models\User;
use App\Services\treasury\FinancialReportService;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Database\QueryException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

require dirname(__DIR__, 2).'/vendor/autoload.php';
$app = require dirname(__DIR__, 2).'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

try {
    $admin = User::query()->findOrFail((int) ($argv[1] ?? 0));
    $payload = json_decode((string) ($argv[2] ?? ''), true, flags: JSON_THROW_ON_ERROR);
    $result = app(FinancialReportService::class)->withdraw($admin, $payload);
    fwrite(STDOUT, json_encode(['outcome' => 'created', 'withdrawal_id' => $result['withdrawal']['id'], 'replayed' => $result['replayed']], JSON_THROW_ON_ERROR));
} catch (HttpExceptionInterface $exception) {
    if ($exception->getStatusCode() === 409) {
        fwrite(STDOUT, json_encode(['outcome' => 'conflict'], JSON_THROW_ON_ERROR));
    } else {
        fwrite(STDERR, $exception::class.': '.$exception->getMessage().PHP_EOL);
        exit(1);
    }
} catch (HttpResponseException $exception) {
    $response = $exception->getResponse();
    fwrite(STDOUT, json_encode([
        'outcome' => 'unavailable',
        'status' => $response->getStatusCode(),
        'retry_after' => $response->headers->get('Retry-After'),
    ], JSON_THROW_ON_ERROR));
} catch (QueryException) {
    fwrite(STDOUT, json_encode(['outcome' => 'database_error'], JSON_THROW_ON_ERROR));
} catch (Throwable $exception) {
    fwrite(STDERR, $exception::class.': '.$exception->getMessage().PHP_EOL);
    exit(1);
}
