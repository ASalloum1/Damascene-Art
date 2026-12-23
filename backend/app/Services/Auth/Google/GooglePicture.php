<?php

namespace App\Services\Auth\Google;

use App\Models\User;
use App\Services\customers\ProfilePhotoService;
use Illuminate\Http\File;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;

/**
 * The customer's picture at Google becomes their profile photo once: the first time that Google opens
 * the account (ADR 0057). The sign-in only notes where the picture is, and the open page then asks for
 * it, because a sign-in holds the database and must not wait for a download.
 */
class GooglePicture
{
    public function __construct(private readonly GoogleClient $google, private readonly ProfilePhotoService $photos) {}

    /** Call each time that Google opens the account. Only the first time counts, also when there is no picture. */
    public function note(User $account, ?string $address): void
    {
        if ($account->google_opened_at === null) {
            $account->forceFill([
                'google_opened_at' => now(),
                'google_picture' => $account->profile_photo_path === null ? $address : null,
            ])->save();
        }
    }

    /** Copies the picture that waits, if one does. It waits for Google, so nobody may call it while a transaction is open. */
    public function take(User $account): void
    {
        $address = $account->google_picture;
        // Before the download, so that there is one try, whatever happens to it.
        if ($address === null || User::query()->whereKey($account->id)->whereNotNull('google_picture')->update(['google_picture' => null]) !== 1) {
            return;
        }
        $picture = $this->google->picture($address, ProfilePhotoService::limits()['max_bytes']);
        if ($picture !== null) {
            $this->keep($account, $picture);
        }
    }

    /** Under the rules of a photo that a customer uploads. They look at the content, not at what Google calls it. */
    private function keep(User $account, string $picture): void
    {
        $file = tempnam(sys_get_temp_dir(), 'google-picture-');
        try {
            file_put_contents($file, $picture);
            $photo = new File($file);
            if (Validator::make(['photo' => $photo], ['photo' => ProfilePhotoService::rules()])->passes()) {
                $this->photos->addFirst($account, $photo);
            } else {
                Log::warning('GooglePicture.keep: what Google gave is not a photo that we accept.', ['type' => $photo->getMimeType(), 'bytes' => strlen($picture)]);
            }
        } finally {
            unlink($file);
        }
    }
}
