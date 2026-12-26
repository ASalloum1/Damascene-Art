<?php

namespace App\Services\restorations;

use Closure;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * The restoration engine, ai-services/mosaic-restore (ADR 0059): it takes one picture at a time, works
 * on it for a minute or more, and is asked about it meanwhile. Every call here is short. Never make one
 * inside a database transaction: SQLite has one writer.
 */
class MosaicEngine
{
    /**
     * @param  string  $photo  a JPEG
     * @param  string  $mask  a PNG of the photo's size
     * @param  ?list<array{float, float}>  $corners  in the photo's pixels
     */
    public function start(string $photo, string $mask, ?array $corners): EngineAnswer
    {
        $response = $this->call('start', fn (PendingRequest $engine): Response => $engine
            ->attach('image', $photo, 'photo.jpg', ['Content-Type' => 'image/jpeg'])
            ->attach('mask', $mask, 'mask.png', ['Content-Type' => 'image/png'])
            ->post('/restorations', $corners === null ? [] : ['corners' => json_encode($corners, JSON_THROW_ON_ERROR)]));
        $id = $response?->json('id');

        return match (true) {
            $response?->status() === 202 && is_string($id) && $id !== '' => new EngineAnswer(EngineAnswer::RUNNING, jobId: $id),
            $response?->status() === 409 => new EngineAnswer(EngineAnswer::BUSY),
            $response?->status() === 422 => EngineAnswer::end($response->json()),
            default => new EngineAnswer(EngineAnswer::UNAVAILABLE),
        };
    }

    public function ask(string $jobId): EngineAnswer
    {
        $response = $this->call('ask', fn (PendingRequest $engine): Response => $engine->get($this->address($jobId)));

        return match (true) {
            $response?->status() === 404 => new EngineAnswer(EngineAnswer::UNKNOWN),
            $response?->status() !== 200 => new EngineAnswer(EngineAnswer::UNAVAILABLE),
            $response->json('status') === 'running' => new EngineAnswer(EngineAnswer::RUNNING, jobId: $jobId),
            $response->json('status') === 'done' => EngineAnswer::end($response->json()),
            default => new EngineAnswer(EngineAnswer::UNAVAILABLE),
        };
    }

    /** @return ?string the restored picture, a PNG */
    public function picture(string $jobId): ?string
    {
        $response = $this->call('picture', fn (PendingRequest $engine): Response => $engine->get($this->address($jobId).'/image'));

        return $response?->status() === 200 ? $response->body() : null;
    }

    /** Stops the work if it still runs, and drops the pictures there. */
    public function forget(string $jobId): bool
    {
        return $this->call('forget', fn (PendingRequest $engine): Response => $engine->delete($this->address($jobId)))?->status() === 204;
    }

    private function address(string $jobId): string
    {
        return '/restorations/'.rawurlencode($jobId);
    }

    /**
     * @param  Closure(PendingRequest): Response  $request
     * @return ?Response null when no answer came
     */
    private function call(string $operation, Closure $request): ?Response
    {
        $url = trim((string) config('services.mosaic.url'));
        $key = trim((string) config('services.mosaic.api_key'));
        if ($url === '' || $key === '') {
            Log::warning('MosaicEngine.'.$operation.': MOSAIC_SERVICE_URL or MOSAIC_SERVICE_API_KEY is not set.');

            return null;
        }
        try {
            $response = $request(Http::baseUrl(rtrim($url, '/'))->withHeaders(['X-API-Key' => $key])->acceptJson()->connectTimeout(2)->timeout(10));
        } catch (Throwable $exception) {
            Log::warning('MosaicEngine.'.$operation.': no answer.', ['exception_class' => $exception::class]);

            return null;
        }
        if ($response->serverError() || in_array($response->status(), [401, 403], true)) {
            Log::warning('MosaicEngine.'.$operation.': refused.', ['status' => $response->status()]);
        }

        return $response;
    }
}
