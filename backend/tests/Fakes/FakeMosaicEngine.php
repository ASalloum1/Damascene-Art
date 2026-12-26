<?php

namespace Tests\Fakes;

use Closure;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;

/**
 * Stands in for ai-services/mosaic-restore over HTTP, with its answers (app/main.py there): one job
 * at a time, jobs in memory, the key on every call.
 */
class FakeMosaicEngine
{
    public const URL = 'http://mosaic.test';

    private const KEY = 'test-mosaic-key';

    /** @var array<string, array{answer: ?array<string, mixed>, picture: ?string}> what it knows, by its own ID */
    public array $jobs = [];

    /** @var list<array{photo: string, mask: string, corners: ?list<list<float>>}> what it was sent */
    public array $received = [];

    /** @var list<string> */
    public array $forgotten = [];

    /** It works on something that is not ours. */
    public bool $busy = false;

    public bool $down = false;

    /** Called when a request arrives, before the answer: what happens elsewhere at that moment. */
    public ?Closure $meanwhile = null;

    /** The next submission is answered with this instead. */
    public ?array $refusal = null;

    public function __construct()
    {
        config(['services.mosaic.url' => self::URL, 'services.mosaic.api_key' => self::KEY]);
        Http::preventStrayRequests();
        Http::fake([self::URL.'/*' => function (Request $request) {
            if ($this->down) {
                return (Http::failedConnection())($request);
            }
            $answer = $this->answer($request);
            if ($this->meanwhile !== null) {
                [$meanwhile, $this->meanwhile] = [$this->meanwhile, null];
                $meanwhile();
            }

            return $answer;
        }]);
    }

    /** The job it works on comes to its end. @param array<string, mixed> $more */
    public function finish(string $code, array $more = [], ?string $picture = null): void
    {
        $this->jobs[$this->running()] = [
            'answer' => ['code' => $code, 'detail' => $code, 'coverage' => null, 'damage_share' => null, 'width' => 400, 'height' => 300, 'seconds' => 75.0, ...$more],
            'picture' => $picture,
        ];
    }

    /** Its jobs live in memory. */
    public function restart(): void
    {
        $this->jobs = [];
    }

    public function running(): ?string
    {
        return array_find_key($this->jobs, fn (array $job): bool => $job['answer'] === null);
    }

    private function answer(Request $request): mixed
    {
        if ($request->header('X-API-Key') !== [self::KEY]) {
            return Http::response(['code' => 'error', 'detail' => 'invalid_key'], 401);
        }
        $path = substr($request->url(), strlen(self::URL));
        if ($request->method() === 'POST' && $path === '/restorations') {
            return $this->take($request);
        }
        preg_match('#^/restorations/([\w-]+)(/image)?$#', $path, $parts);
        $id = $parts[1];
        if ($request->method() === 'DELETE') {
            unset($this->jobs[$id]);
            $this->forgotten[] = $id;

            return Http::response(null, 204);
        }
        if (! isset($this->jobs[$id])) {
            return Http::response(['code' => 'unknown'], 404);
        }
        ['answer' => $answer, 'picture' => $picture] = $this->jobs[$id];
        if (isset($parts[2])) {
            return $picture === null ? Http::response(['code' => 'error'], 409) : Http::response($picture, 200, ['Content-Type' => 'image/png']);
        }

        return Http::response(['id' => $id] + ($answer === null ? ['status' => 'running'] : ['status' => 'done'] + $answer));
    }

    private function take(Request $request): mixed
    {
        if ($this->refusal !== null) {
            [$refusal, $this->refusal] = [$this->refusal, null];

            return Http::response($refusal, 422);
        }
        if ($this->busy || $this->running() !== null) {
            return Http::response(['code' => 'busy'], 409);
        }
        $fields = array_column($request->data(), 'contents', 'name');
        [$photo, $mask] = [getimagesizefromstring($fields['image']), getimagesizefromstring($fields['mask'])];
        if (array_slice($photo, 0, 2) !== array_slice($mask, 0, 2) || $mask[2] !== IMAGETYPE_PNG) {
            return Http::response(['code' => 'error', 'detail' => 'mask_size'], 422);
        }
        $this->received[] = [
            'photo' => $fields['image'],
            'mask' => $fields['mask'],
            'corners' => isset($fields['corners']) ? json_decode($fields['corners'], true) : null,
        ];
        $id = 'job-'.count($this->received);
        $this->jobs[$id] = ['answer' => null, 'picture' => null];

        return Http::response(['id' => $id, 'status' => 'running'], 202);
    }
}
