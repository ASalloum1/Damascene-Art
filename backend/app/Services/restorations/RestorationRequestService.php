<?php

namespace App\Services\restorations;

use App\Exceptions\RestorationRefused;
use App\Models\Customer;
use App\Models\Restoration;
use App\Models\SpecialOrder;
use App\Services\shared\NotificationService;
use App\Support\RestorationStatus;
use App\Support\SpecialOrderPresenter;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Throwable;

/**
 * «أرسل للمتجر»: a customer asks the store to restore a box (#415, ADR 0061). From then on it is a custom
 * order like any other: the admin prices, decides and delivers it.
 *
 * Copying the pictures and drawing on one takes part of a second, and SQLite has one writer: so this request
 * holds no transaction either (BootstrapPortalSession::COMMITS_ITSELF).
 */
class RestorationRequestService
{
    /** As long as a description on a custom order (StoreSpecialOrderRequest). */
    public const NOTE_MAX = 2000;

    public function __construct(
        private readonly RestorationRequestPictures $pictures,
        private readonly NotificationService $notifications,
    ) {}

    /**
     * One of the customer's restorations, with a proposal or without one. The second time answers with the
     * request of the first, which `wasRecentlyCreated` tells apart.
     */
    public function sendRestoration(Customer $customer, int $restorationId, ?string $note): SpecialOrder
    {
        $restoration = Restoration::query()->where('customer_id', $customer->id)->find($restorationId);
        if ($restoration === null) {
            return $this->sentBeforeDeletion($customer, $restorationId) ?? throw $this->notFound();
        }
        // Its folder's random name and not its number, which SQLite can give out again (migration 000415).
        $source = ['request_key' => $restoration->folder];
        if ($sent = $this->alreadySent($customer, $source)) {
            return $sent;
        }
        if (in_array($restoration->status, RestorationStatus::IN_PREPARATION, true)) {
            throw $this->notFinished();
        }
        $pictures = $this->pictures->of($restoration) ?? throw $this->notFound();

        return $this->keep($customer, [...$source, 'restoration_id' => $restoration->id], $note, $pictures, fn () => $this->refuseIfChanged($restoration));
    }

    /**
     * Without a restoration: from a customer who cannot paint the damage, or whose painting cannot become a
     * restoration (it covers too much, or the day's pictures are used up).
     *
     * @param  string  $requestKey  a UUID that the page makes once for each form it shows
     * @param  mixed  $photo  the request's file
     * @param  ?string  $note  the damage in words; the caller asks for it when there is no mask
     * @param  mixed  $mask  the request's file with the damage painted on that photo, or null
     */
    public function sendPhoto(Customer $customer, string $requestKey, mixed $photo, ?string $note, mixed $mask = null): SpecialOrder
    {
        $source = ['request_key' => $requestKey];
        if ($sent = $this->alreadySent($customer, $source)) {
            return $sent;
        }
        $photo = UprightPhoto::fromUpload($photo);
        $pictures = [RestorationRequestPictures::ORIGINAL => $photo->jpeg];
        if ($mask !== null) {
            $pictures[RestorationRequestPictures::MARKED] = MarkedPhoto::draw($photo->jpeg, DamageMask::fromUpload($mask, $photo)->png);
        }

        return $this->keep($customer, $source, $note, $pictures);
    }

    /**
     * @param  array{request_key: string, restoration_id?: int}  $source  what the customer sends only once
     * @param  array<string, string>  $pictures  contents by kind
     * @param  ?Closure(): void  $check  a last look, under the write lock
     */
    private function keep(Customer $customer, array $source, ?string $note, array $pictures, ?Closure $check = null): SpecialOrder
    {
        $folder = $this->pictures->store($pictures);
        try {
            $request = ShortTransaction::run(function () use ($customer, $source, $note, $pictures, $folder, $check): SpecialOrder {
                $check?->__invoke();
                $request = SpecialOrder::query()->create([
                    'customer_id' => $customer->id,
                    'type' => SpecialOrder::TYPE_CUSTOM,
                    'is_restoration' => true,
                    ...$source,
                    'notes' => $note,
                    'pictures_folder' => $folder,
                    'pictures' => array_keys($pictures),
                    'status' => 'new',
                    'is_read' => false,
                ]);
                // In here, so that the request and the admin's notification exist together or not at all.
                $this->notifications->notifyNewSpecialOrder($request);

                return $request;
            });
        } catch (Throwable $exception) {
            $this->pictures->delete($folder);
            // Pressed twice at the same moment: the migration's indexes keep the second one out.
            $sent = $exception instanceof UniqueConstraintViolationException ? $this->alreadySent($customer, $source) : null;

            return $sent ?? throw $exception;
        }

        return $request->load(SpecialOrderPresenter::RELATIONS);
    }

    /** @param  array{request_key: string}  $source */
    private function alreadySent(Customer $customer, array $source): ?SpecialOrder
    {
        return $this->requestsOf($customer)->firstWhere('request_key', $source['request_key']);
    }

    /** Pressed again on a page that was open while the restoration was deleted: the page knows only its number. */
    private function sentBeforeDeletion(Customer $customer, int $restorationId): ?SpecialOrder
    {
        return $this->requestsOf($customer)->where('restoration_id', $restorationId)->latest('id')->first();
    }

    /** @return Builder<SpecialOrder> */
    private function requestsOf(Customer $customer): Builder
    {
        return SpecialOrder::query()->where('customer_id', $customer->id)->with(SpecialOrderPresenter::RELATIONS);
    }

    /** Copying its pictures took a moment. Changes nothing, but it is a write: it takes the write lock (ShortTransaction). */
    private function refuseIfChanged(Restoration $restoration): void
    {
        $asCopied = Restoration::query()->whereKey($restoration->id)->where('folder', $restoration->folder)->where('status', $restoration->status)
            ->toBase()->update(['folder' => $restoration->folder]);
        if ($asCopied === 0) {
            throw Restoration::query()->whereKey($restoration->id)->exists() ? $this->notFinished() : $this->notFound();
        }
    }

    private function notFinished(): RestorationRefused
    {
        return new RestorationRefused('restoration_not_finished', 409);
    }

    private function notFound(): RestorationRefused
    {
        return new RestorationRefused('not_found', 404);
    }
}
