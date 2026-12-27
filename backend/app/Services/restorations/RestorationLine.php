<?php

namespace App\Services\restorations;

use App\Jobs\AdvanceRestorations;
use App\Jobs\ForgetOnEngine;
use App\Models\Restoration;
use App\Support\RestorationStatus;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

/**
 * «الدور»: the pictures go through the engine one after another (ADR 0060). One queued job moves the whole
 * line in short steps, and between two steps it goes back into the queue, so emails and notifications
 * never wait for a picture.
 */
class RestorationLine
{
    private const ROW = 1;

    /**
     * Seconds between two questions about a picture: few at first, more as it takes longer. Every step of the
     * queue writes, and on SQLite a write can cost somebody else theirs (ADR 0054).
     */
    private const SOONEST = 3;

    private const LATEST = 10;

    private const AFTER_BUSY = 5;

    /** Seconds without an answer about a running picture before it fails: a restart takes a few. */
    private const ENGINE_MAY_BE_AWAY = 60;

    /**
     * Seconds after which the next step came too late for a line that moves: the longest wait, the worker's own
     * pause between two looks for work (3) and a little room. So everything was off, and it may all be starting.
     */
    private const PAUSED_AFTER = 15;

    /**
     * Seconds without a step or a start before the line counts as stopped: longer than the slowest step, the
     * longest wait and the jobs that may be before it in the queue. A line that was only late, because its step
     * waits for a scene (PoliteSqliteConnection), gets a second job, and one ends.
     */
    private const STOPPED_AFTER = 150;

    public function __construct(
        private readonly MosaicEngine $engine,
        private readonly RestorationPictures $pictures,
        private readonly RestorationAnnouncer $announcer,
    ) {}

    /**
     * Call it in the transaction that puts a picture in the line. The newest start holds the only valid token,
     * so however many jobs there are, one goes on and the others end at their next step.
     */
    public function start(): void
    {
        $token = (string) Str::uuid();
        DB::table('restoration_line')->upsert(['id' => self::ROW, 'token' => $token, 'started_at' => now()], ['id'], ['token', 'started_at']);
        $this->queueWithThisChange(new AdvanceRestorations($token));
    }

    /** Call it in the transaction that deletes a picture on which the engine works. */
    public function stopEngine(string $engineJobId): void
    {
        $this->queueWithThisChange(new ForgetOnEngine($engineJobId));
    }

    /**
     * The database queue saves the job in the caller's transaction: both or neither. Any other queue could
     * run it before the commit, so it gets the job afterwards.
     */
    private function queueWithThisChange(AdvanceRestorations|ForgetOnEngine $job): void
    {
        $job->afterCommit = config('queue.connections.'.config('queue.default').'.driver') !== 'database';
        dispatch($job);
    }

    /**
     * For a line that lost its job, while somebody looks at a waiting picture. `npm run dev` runs no scheduler
     * (routes/console.php), so `restorations:tidy` alone would not do.
     */
    public function startIfStopped(): void
    {
        $line = DB::table('restoration_line')->where('id', self::ROW)->first(['started_at', 'stepped_at']);
        if ($line !== null && now()->subSeconds(self::STOPPED_AFTER)->lessThan(max($line->started_at, $line->stepped_at))) {
            return;
        }
        if (Restoration::query()->whereIn('status', RestorationStatus::IN_PREPARATION)->exists()) {
            DB::transaction(fn () => $this->start());
        }
    }

    public function isMovedBy(string $token): bool
    {
        return DB::table('restoration_line')->where('id', self::ROW)->where('token', $token)->exists();
    }

    /**
     * @param  CarbonInterface  $steppedAt  when the step was over, before it waited to write this: nobody asks the
     *                                      service during such a wait, so a long one is a pause of the line
     * @return bool false when another job moves the line now
     */
    public function noteStep(string $token, CarbonInterface $steppedAt): bool
    {
        return DB::table('restoration_line')->where('id', self::ROW)->where('token', $token)->update(['stepped_at' => $steppedAt]) === 1;
    }

    /**
     * One question or one submission. Nothing that goes wrong here may end the line.
     *
     * @return ?int seconds until the next step, or null when no picture is left
     */
    public function step(): ?int
    {
        try {
            $this->noticePause();
            $current = $this->first(RestorationStatus::Processing, 'started_at');
            if ($current !== null) {
                $this->follow($current);
            }
            if ($this->first(RestorationStatus::Processing, 'started_at') === null) {
                $next = $this->first(RestorationStatus::Queued, 'queued_at');
                if ($next !== null) {
                    $this->submit($next);
                }
            }

            return $this->secondsToNextStep();
        } catch (Throwable $exception) {
            Log::error('RestorationLine.step: this step failed and is tried again.', [
                'exception_class' => $exception::class,
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return self::LATEST;
        }
    }

    /**
     * While everything was off, nobody asked the service, so that time is no outage. The service checks itself
     * when it starts and answers later than the worker asks: from this step on it gets its time once more.
     */
    private function noticePause(): void
    {
        $waitingSince = Restoration::query()->whereIn('status', RestorationStatus::IN_PREPARATION)->toBase()->min('queued_at');
        if ($waitingSince === null) {
            return;
        }
        // A line without pictures makes no steps, and that is no pause either.
        $movedAt = max($waitingSince, DB::table('restoration_line')->where('id', self::ROW)->value('stepped_at'));
        if (now()->subSeconds(self::PAUSED_AFTER)->greaterThan($movedAt)) {
            DB::transaction(fn () => DB::table('restoration_line')->where('id', self::ROW)->update(['resumed_at' => now()]));
        }
    }

    private function engineMayBeStarting(): bool
    {
        $resumedAt = DB::table('restoration_line')->where('id', self::ROW)->value('resumed_at');

        return $resumedAt !== null && now()->subSeconds(self::ENGINE_MAY_BE_AWAY)->lessThan($resumedAt);
    }

    private function secondsToNextStep(): ?int
    {
        $current = $this->first(RestorationStatus::Processing, 'started_at');
        if ($current !== null) {
            return max(self::SOONEST, min(self::LATEST, intdiv((int) $current->started_at->diffInSeconds(now()), 10)));
        }

        return $this->first(RestorationStatus::Queued, 'queued_at') === null ? null : self::AFTER_BUSY;
    }

    private function first(RestorationStatus $status, string $since): ?Restoration
    {
        return Restoration::query()->where('status', $status)->orderBy($since)->orderBy('id')->first();
    }

    private function submit(Restoration $restoration): void
    {
        $photo = $this->pictures->photo($restoration);
        $mask = $this->pictures->mask($restoration);
        if ($photo === null || $mask === null) {
            $this->end($restoration, new EngineAnswer(EngineAnswer::ERROR, 'our_files_are_gone'));

            return;
        }
        $answer = $this->engine->start(
            $photo,
            $mask,
            $restoration->corners === null ? null : LidCorners::inPixels($restoration->corners, $restoration->width, $restoration->height),
        );
        if ($answer->code === EngineAnswer::BUSY || $answer->code === EngineAnswer::UNAVAILABLE && $this->engineMayBeStarting()) {
            return; // It keeps its place.
        }
        if ($answer->code !== EngineAnswer::RUNNING) {
            $this->end($restoration, $answer);

            return;
        }
        $started = $this->move($restoration, [
            'status' => RestorationStatus::Processing,
            'engine_job_id' => $answer->jobId,
            'started_at' => now(),
            'unreachable_since' => null,
        ]);
        if (! $started) {
            $this->engine->forget($answer->jobId);
        }
    }

    private function follow(Restoration $restoration): void
    {
        $answer = $this->engine->ask($restoration->engine_job_id);
        match ($answer->code) {
            EngineAnswer::RUNNING => $this->wait($restoration),
            EngineAnswer::UNAVAILABLE => $this->waitForEngine($restoration),
            EngineAnswer::UNKNOWN => $this->repeatOnce($restoration),
            EngineAnswer::READY => $this->save($restoration, $answer),
            default => $this->end($restoration, $answer),
        };
    }

    private function wait(Restoration $restoration): void
    {
        if ($restoration->started_at->diffInSeconds(now()) > config('services.mosaic.give_up_after')) {
            $this->end($restoration, new EngineAnswer(EngineAnswer::ERROR, 'over_our_time_limit'));
        } elseif ($restoration->unreachable_since !== null) {
            $this->move($restoration, ['unreachable_since' => null]);
        }
    }

    /** It may be restarting. Only the first missing answer is noted, so an outage costs no write per step. */
    private function waitForEngine(Restoration $restoration): void
    {
        if ($restoration->unreachable_since === null) {
            // The time is taken when the transaction has begun: the wait for it is no outage (PoliteSqliteConnection).
            DB::transaction(fn () => $this->move($restoration, ['unreachable_since' => now()]));
        } elseif ($restoration->unreachable_since->diffInSeconds(now()) >= self::ENGINE_MAY_BE_AWAY && ! $this->engineMayBeStarting()) {
            $this->end($restoration, new EngineAnswer(EngineAnswer::UNAVAILABLE));
        }
    }

    /** The engine was restarted and lost the picture. It goes back to its place in the line, once. */
    private function repeatOnce(Restoration $restoration): void
    {
        if ($restoration->resumes > 0) {
            $this->end($restoration, new EngineAnswer(EngineAnswer::UNKNOWN));

            return;
        }
        $this->move($restoration, ['status' => RestorationStatus::Queued, 'resumes' => 1, 'engine_job_id' => null, 'started_at' => null, 'unreachable_since' => null]);
    }

    private function save(Restoration $restoration, EngineAnswer $answer): void
    {
        $picture = $this->engine->picture($restoration->engine_job_id);
        if ($picture === null) {
            $this->waitForEngine($restoration);

            return;
        }
        $proposal = $this->pictures->storeProposal($restoration, $picture);
        if ($proposal === null) {
            $this->end($restoration, new EngineAnswer(EngineAnswer::ERROR, 'unreadable_proposal'));

            return;
        }
        $saved = false;
        try {
            $saved = $this->finish($restoration, RestorationStatus::Ready, ['proposal' => $proposal, 'damage_share' => $answer->damageShare]);
        } finally {
            if (! $saved) {
                $this->pictures->deleteProposal($restoration, $proposal);
            }
        }
    }

    /** Every end but a finished picture. */
    private function end(Restoration $restoration, EngineAnswer $answer): void
    {
        [$status, $reason] = match ($answer->code) {
            // The engine looks for the box only while nobody pointed at its corners, so nobody is asked twice.
            EngineAnswer::CORNERS_NOT_FOUND => $restoration->corners === null
                ? [RestorationStatus::NeedsCorners, null]
                : [RestorationStatus::Rejected, EngineAnswer::IMAGE_UNSUITABLE],
            EngineAnswer::IMAGE_UNSUITABLE, EngineAnswer::DAMAGE_TOO_LARGE => [RestorationStatus::Rejected, $answer->code],
            default => [RestorationStatus::Failed, null],
        };
        Log::log($status === RestorationStatus::Failed ? 'warning' : 'info', 'RestorationLine.end: a picture was not restored.', [
            'restoration_id' => $restoration->id,
            'code' => $answer->code,
            'detail' => $answer->detail,
        ]);
        $this->finish($restoration, $status, ['reason' => $reason, 'damage_share' => $answer->damageShare]);
    }

    /**
     * @param  array<string, mixed>  $outcome
     * @return bool false when the restoration is no longer as this step found it
     */
    private function finish(Restoration $restoration, RestorationStatus $status, array $outcome): bool
    {
        $finished = $this->move($restoration, [...$outcome, 'status' => $status, 'engine_job_id' => null, 'unreachable_since' => null, 'finished_at' => now()]);
        if ($restoration->engine_job_id !== null) {
            $this->engine->forget($restoration->engine_job_id);
        }

        return $finished;
    }

    /**
     * Changes the restoration only while it is as this step found it, and tells its owner of a new state.
     *
     * @param  array<string, mixed>  $changes
     * @return bool false when its owner deleted it meanwhile, or another step changed it
     */
    private function move(Restoration $restoration, array $changes): bool
    {
        // SQLite only: one write needs no transaction, but only a transaction of the worker waits politely (PoliteSqliteConnection).
        $moved = DB::transaction(fn (): bool => Restoration::query()->whereKey($restoration->id)
            ->where('status', $restoration->status)
            ->where('engine_job_id', $restoration->engine_job_id)
            ->update($changes) === 1);
        if ($moved && isset($changes['status'])) {
            $this->announcer->announce($restoration, $changes['status']);
        }

        return $moved;
    }
}
