<?php

namespace App\Services\restorations;

use App\Exceptions\RestorationRefused;
use App\Models\Customer;
use App\Models\Restoration;
use App\Support\AiPhoto;
use App\Support\BusinessDay;
use App\Support\RestorationStatus;
use Closure;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Throwable;

/** What a customer does with the restorations of their boxes (#414, ADR 0060). */
class RestorationService
{
    public function __construct(
        private readonly RestorationPictures $pictures,
        private readonly RestorationLine $line,
        private readonly RestorationAnnouncer $announcer,
    ) {}

    /** @return Collection<int, Restoration> newest first */
    public function listFor(Customer $customer): Collection
    {
        $this->keepLineMoving();

        return Restoration::query()->where('customer_id', $customer->id)->with('request:id,request_key')->latest('id')->get();
    }

    /**
     * Everything the page has to know before a customer sends a picture, so that it holds no number of its own.
     *
     * @return array<string, mixed>
     *
     * @scramble-return array{
     *     per_day: int, left_today: int, max_bytes: int, types: list<string>, max_painted_share_of_picture: float, large_damage_share: float,
     * }
     */
    public function limits(Customer $customer): array
    {
        return [
            'per_day' => $this->perDay(),
            'left_today' => $this->leftToday($customer),
            'max_bytes' => AiPhoto::MAX_KILOBYTES * 1024,
            'types' => array_values(UprightPhoto::TYPES),
            'max_painted_share_of_picture' => DamageMask::MAX_SHARE_OF_PICTURE,
            'large_damage_share' => config('services.mosaic.large_damage_share'),
        ];
    }

    /** One picture as its owner looks at it. */
    public function show(Customer $customer, int $id): Restoration
    {
        $this->keepLineMoving();

        return $this->findFor($customer, $id);
    }

    /** Another customer's restoration is not found, like one that does not exist. */
    public function findFor(Customer $customer, int $id): Restoration
    {
        return Restoration::query()->where('customer_id', $customer->id)->find($id)
            ?? throw new RestorationRefused('not_found', 404);
    }

    /**
     * Opening and turning a phone photo takes a second, and SQLite has one writer. So the request holds no
     * transaction (BootstrapPortalSession::COMMITS_ITSELF): the pictures first, then one short transaction.
     *
     * @param  mixed  $photo  the request's file
     * @param  mixed  $mask  the request's file: the damage painted on that photo
     */
    public function send(Customer $customer, mixed $photo, mixed $mask): Restoration
    {
        // Saves the work on a picture that will be refused. The transaction below decides.
        $this->refuseASecond($customer);
        if ($this->leftToday($customer) === 0) {
            throw $this->dailyLimitReached();
        }
        $photo = UprightPhoto::fromUpload($photo);
        $mask = DamageMask::fromUpload($mask, $photo);
        if ($mask->share > DamageMask::MAX_SHARE_OF_PICTURE) {
            throw new RestorationRefused('mask_covers_too_much', 422, ['percent' => (int) round(100 * DamageMask::MAX_SHARE_OF_PICTURE)]);
        }
        $folder = $this->pictures->store($photo, $mask);
        try {
            return ShortTransaction::run(function () use ($customer, $photo, $folder): Restoration {
                $this->countToday($customer);
                $this->refuseASecond($customer);

                $restoration = Restoration::query()->create([
                    'customer_id' => $customer->id,
                    'status' => RestorationStatus::Queued,
                    'folder' => $folder,
                    'width' => $photo->width,
                    'height' => $photo->height,
                    'queued_at' => now(),
                ]);
                $this->line->start();
                $this->announcer->announce($restoration, RestorationStatus::Queued);

                return $restoration;
            });
        } catch (Throwable $exception) {
            $this->pictures->delete($folder);
            // Two requests at the same moment: the index in the migration keeps the second one out.
            throw $exception instanceof UniqueConstraintViolationException ? $this->inProgress() : $exception;
        }
    }

    /** @param  mixed  $corners  shares 0..1 of the photo */
    public function giveCorners(Customer $customer, int $id, mixed $corners): Restoration
    {
        return $this->putBackInLine($customer, $id, RestorationStatus::NeedsCorners, new RestorationRefused('corners_not_expected', 409),
            fn (Restoration $restoration): array => ['corners' => LidCorners::fromRequest($corners, $restoration->width, $restoration->height)]);
    }

    /** The same picture again after a fault of ours. */
    public function retry(Customer $customer, int $id): Restoration
    {
        return $this->putBackInLine($customer, $id, RestorationStatus::Failed, new RestorationRefused('retry_not_possible', 409));
    }

    /**
     * Neither counts as a new picture. The request took the write lock before its first read, so nobody
     * changes the picture between the checks and the change (BootstrapPortalSession).
     *
     * @param  ?Closure(Restoration): array<string, mixed>  $changes
     */
    private function putBackInLine(Customer $customer, int $id, RestorationStatus $from, RestorationRefused $refusal, ?Closure $changes = null): Restoration
    {
        $restoration = $this->findFor($customer, $id);
        if ($restoration->status !== $from) {
            throw $refusal;
        }
        $changes = $changes === null ? [] : $changes($restoration);
        $this->refuseASecond($customer);
        $restoration->update([
            ...$changes,
            'status' => RestorationStatus::Queued,
            'reason' => null,
            'damage_share' => null,
            'resumes' => 0,
            'queued_at' => now(),
            'started_at' => null,
            'finished_at' => null,
        ]);
        $this->line->start();
        $this->announcer->announce($restoration, RestorationStatus::Queued);

        return $restoration;
    }

    /** For good: the row now, the files right after the commit, and the engine as soon as the queue tells it. */
    public function delete(Customer $customer, int $id): void
    {
        $restoration = $this->findFor($customer, $id);
        $restoration->delete();
        if ($restoration->engine_job_id !== null) {
            $this->line->stopEngine($restoration->engine_job_id);
        }
        DB::afterCommit(fn () => $this->pictures->delete($restoration->folder));
    }

    /** SQLite only: after the page's own transaction, which only reads, because a write after a read is refused at once. */
    private function keepLineMoving(): void
    {
        DB::afterCommit(fn () => rescue(fn () => $this->line->startIfStopped()));
    }

    private function refuseASecond(Customer $customer): void
    {
        if (Restoration::query()->where('customer_id', $customer->id)->whereIn('status', RestorationStatus::IN_PREPARATION)->exists()) {
            throw $this->inProgress();
        }
    }

    /** Starts with a write: SQLite makes that one wait for another writer, and refuses a write after a read at once. */
    private function countToday(Customer $customer): void
    {
        $today = ['customer_id' => $customer->id, 'day' => BusinessDay::today()->date()];
        DB::table('restoration_days')->insertOrIgnore($today + ['sent' => 0]);
        if (DB::table('restoration_days')->where($today)->where('sent', '<', $this->perDay())->increment('sent') === 0) {
            throw $this->dailyLimitReached();
        }
    }

    private function leftToday(Customer $customer): int
    {
        $sent = DB::table('restoration_days')->where('customer_id', $customer->id)->where('day', BusinessDay::today()->date())->value('sent');

        return max(0, $this->perDay() - (int) $sent);
    }

    private function perDay(): int
    {
        return config('services.mosaic.per_day');
    }

    private function dailyLimitReached(): RestorationRefused
    {
        return new RestorationRefused('daily_limit_reached', 429, ['count' => $this->perDay()]);
    }

    private function inProgress(): RestorationRefused
    {
        return new RestorationRefused('restoration_in_progress', 409);
    }
}
