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
        private readonly RestorationService $restorations,
        private readonly RestorationRequestPictures $pictures,
        private readonly NotificationService $notifications,
    ) {}

    /**
     * One of the customer's restorations, with a proposal or without one. The second time answers with the
     * request of the first, which `wasRecentlyCreated` tells apart.
     */
    public function sendRestoration(Customer $customer, int $restorationId, ?string $note): SpecialOrder
    {
        $source = ['restoration_id' => $restorationId];
        if ($sent = $this->alreadySent($customer, $source)) {
            return $sent;
        }
        $restoration = $this->restorations->findFor($customer, $restorationId);
        if (in_array($restoration->status, RestorationStatus::IN_PREPARATION, true)) {
            throw $this->notFinished();
        }
        $pictures = $this->pictures->of($restoration) ?? throw $this->notFound();

        return $this->keep($customer, $source, $note, $pictures, fn () => $this->refuseIfChanged($restoration));
    }

    /**
     * Without a restoration: the damage in words, from a customer who cannot paint it.
     *
     * @param  string  $requestKey  a UUID that the page makes once for each form it shows
     * @param  mixed  $photo  the request's file
     */
    public function sendPhoto(Customer $customer, string $requestKey, mixed $photo, string $note): SpecialOrder
    {
        $source = ['request_key' => $requestKey];

        return $this->alreadySent($customer, $source)
            ?? $this->keep($customer, $source, $note, [RestorationRequestPictures::ORIGINAL => UprightPhoto::fromUpload($photo)->jpeg]);
    }

    /**
     * @param  array<string, int|string>  $source  what the customer sends only once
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

    /** @param  array<string, int|string>  $source */
    private function alreadySent(Customer $customer, array $source): ?SpecialOrder
    {
        return SpecialOrder::query()->where('customer_id', $customer->id)->where($source)->with(SpecialOrderPresenter::RELATIONS)->first();
    }

    /** Copying its pictures took a moment. Changes nothing, but it is a write: it takes the write lock (ShortTransaction). */
    private function refuseIfChanged(Restoration $restoration): void
    {
        $asCopied = Restoration::query()->whereKey($restoration->id)->where('status', $restoration->status)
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
