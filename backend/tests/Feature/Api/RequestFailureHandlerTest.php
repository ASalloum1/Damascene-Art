<?php

namespace Tests\Feature\Api;

use App\Http\Controllers\Controller;
use Error;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\QueryException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;
use Throwable;

class RequestFailureHandlerTest extends TestCase
{
    private function controller(): Controller
    {
        return new class extends Controller
        {
            public function handle(callable $callback, bool $translate = false, bool $translateMissingRecords = false): JsonResponse
            {
                return $this->handleRequestFailure($callback, 'Unable to complete request.', 'Test operation failed.', $translate, $translateMissingRecords);
            }
        };
    }

    public static function responseStatuses(): iterable
    {
        foreach ([200, 201, 403, 404, 422] as $status) {
            yield (string) $status => [$status];
        }
    }

    #[DataProvider('responseStatuses')]
    public function test_explicit_response_is_returned_unchanged(int $status): void
    {
        Log::spy();
        $controller = $this->controller();
        $response = response()->json(['data' => ['id' => 42]], $status, ['X-Contract' => 'preserved']);

        $this->assertSame($response, $controller->handle(fn () => $response));
        $this->assertSame($status, $response->getStatusCode());
        $this->assertSame('preserved', $response->headers->get('X-Contract'));
        $this->assertSame('{"data":{"id":42}}', $response->getContent());
        Log::shouldNotHaveReceived('error');
    }

    public static function unexpectedFailures(): iterable
    {
        foreach ([false, true] as $translate) {
            yield 'exception, translate='.($translate ? 'yes' : 'no') => ['exception', $translate];
            yield 'PHP error, translate='.($translate ? 'yes' : 'no') => ['error', $translate];
            yield 'SQL bindings, translate='.($translate ? 'yes' : 'no') => ['sql', $translate];
        }
        yield 'HTTP treated as unexpected' => ['http', false];
    }

    #[DataProvider('unexpectedFailures')]
    public function test_unexpected_failures_return_exact_fallback_and_only_safe_diagnostics(string $kind, bool $translate): void
    {
        $exception = match ($kind) {
            'error' => new Error('EXCEPTION_SECRET_MARKER'),
            'sql' => new QueryException('sqlite', 'select * from users where password = ?', ['SQL_SECRET_MARKER'], new RuntimeException('EXCEPTION_SECRET_MARKER')),
            'http' => new HttpException(409, 'EXCEPTION_SECRET_MARKER'),
            default => new RuntimeException('EXCEPTION_SECRET_MARKER'),
        };
        Log::spy();

        $response = $this->controller()->handle(fn () => throw $exception, $translate);

        $this->assertSame(500, $response->getStatusCode());
        $this->assertSame('{"message":"Unable to complete request."}', $response->getContent());
        Log::shouldHaveReceived('error')->with('Test operation failed.', [
            'exception_class' => $exception::class,
            'file' => $exception->getFile(),
            'line' => $exception->getLine(),
        ])->once();
        Log::shouldHaveReceived('error')->once();
    }

    public static function expectedFailures(): iterable
    {
        foreach ([false, true] as $translate) {
            yield 'HttpResponseException, translate='.($translate ? 'yes' : 'no') => ['response', $translate];
            yield 'ValidationException, translate='.($translate ? 'yes' : 'no') => ['validation', $translate];
        }
    }

    #[DataProvider('expectedFailures')]
    public function test_validation_exceptions_pass_through_without_logging(string $kind, bool $translate): void
    {
        $exception = $kind === 'response'
            ? new HttpResponseException(response()->json(['message' => 'Validation failed.', 'errors' => ['name' => ['Required.']]], 422, ['X-Validation' => 'preserved']))
            : ValidationException::withMessages(['name' => 'Required.']);
        Log::spy();
        try {
            $this->controller()->handle(fn () => throw $exception, $translate);
            $this->fail('The original validation exception must reach Laravel.');
        } catch (Throwable $actual) {
            $this->assertSame($exception, $actual);
        }
        Log::shouldNotHaveReceived('error');
    }

    public function test_opted_in_http_exception_keeps_message_and_status_without_forwarding_headers(): void
    {
        Log::spy();
        $response = $this->controller()->handle(
            fn () => throw new HttpException(409, 'Expected conflict.', null, ['X-Expected' => 'not-forwarded']),
            true,
        );

        $this->assertSame(409, $response->getStatusCode());
        $this->assertSame('{"message":"Expected conflict."}', $response->getContent());
        $this->assertFalse($response->headers->has('X-Expected'));
        Log::shouldNotHaveReceived('error');
    }

    public function test_model_not_found_remains_unexpected_for_existing_http_exception_callers(): void
    {
        $exception = new ModelNotFoundException('Model not found.');
        Log::spy();

        $response = $this->controller()->handle(fn () => throw $exception, true);

        $this->assertSame(500, $response->getStatusCode());
        $this->assertSame('{"message":"Unable to complete request."}', $response->getContent());
        Log::shouldHaveReceived('error')->with('Test operation failed.', [
            'exception_class' => $exception::class,
            'file' => $exception->getFile(),
            'line' => $exception->getLine(),
        ])->once();
    }

    public function test_model_not_found_can_be_translated_by_explicit_opt_in(): void
    {
        $exception = new ModelNotFoundException('Model not found.');
        Log::spy();
        $response = $this->controller()->handle(fn () => throw $exception, true, true);

        $this->assertSame(404, $response->getStatusCode());
        $this->assertSame('{"message":"Resource not found."}', $response->getContent());
        Log::shouldNotHaveReceived('error');
    }
}
