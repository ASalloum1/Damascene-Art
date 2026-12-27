<?php

namespace App\Services\customers;

use App\Models\User;
use Illuminate\Http\File;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * The customer's profile photo on «حسابي» (#253). One limit serves the API rule and the form:
 * the profile response hands the form these limits.
 */
class ProfilePhotoService
{
    /** Laravel's `max` rule counts kilobytes: 5 MB, as the other photo forms (contact, support, gallery). */
    public const MAX_KILOBYTES = 5120;

    public const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

    private const DIRECTORY = 'profile-photos';

    /** Google's picture is not wanted any more (ADR 0057). */
    private const CUSTOMER_CHOSE = ['google_picture' => null];

    /** @return list<string> */
    public static function rules(): array
    {
        return ['required', 'file', 'image', 'mimes:jpg,jpeg,png,webp', 'mimetypes:'.implode(',', self::TYPES), 'max:'.self::MAX_KILOBYTES];
    }

    /** @return array{max_bytes: int, types: list<string>} */
    public static function limits(): array
    {
        return ['max_bytes' => self::MAX_KILOBYTES * 1024, 'types' => self::TYPES];
    }

    public static function url(User $user): ?string
    {
        return $user->profile_photo_path ? '/storage/'.$user->profile_photo_path : null;
    }

    /**
     * The profile as CustomerPortalService maps it, plus the photo.
     *
     * @param  array<string, mixed>  $profile
     * @return array<string, mixed>
     */
    public static function withPhoto(array $profile, User $user): array
    {
        return $profile + ['profile_photo_url' => self::url($user)];
    }

    /** Stores the new photo first, then deletes the one it replaces, once the account's change can no longer be undone. */
    public function replace(User $user, UploadedFile $photo): void
    {
        $previous = $user->profile_photo_path;
        $this->store($photo, fn (string $path): bool => $user->forceFill(['profile_photo_path' => $path, ...self::CUSTOMER_CHOSE])->save());
        $this->forget($previous);
    }

    /** A photo that the customer did not pick: only an account without one takes it. */
    public function addFirst(User $user, File $photo): void
    {
        $this->store($photo, fn (string $path): bool => User::query()->whereKey($user->id)->whereNull('profile_photo_path')
            ->update(['profile_photo_path' => $path]) === 1);
    }

    /**
     * The public disk returns false on a failed write instead of throwing, so that stops here and the
     * account keeps what it had.
     *
     * @param  callable(string): bool  $assign  gives the account the stored path; without that, the file goes again
     */
    private function store(UploadedFile|File $photo, callable $assign): void
    {
        $path = Storage::disk('public')->putFile(self::DIRECTORY, $photo);
        if (! is_string($path) || $path === '') {
            throw new HttpException(503, 'The profile photo could not be stored.');
        }
        $assigned = false;
        try {
            $assigned = $assign($path);
        } finally {
            if (! $assigned) {
                Storage::disk('public')->delete($path);
            }
        }
    }

    public function remove(User $user): void
    {
        $previous = $user->profile_photo_path;
        $user->forceFill(['profile_photo_path' => null, ...self::CUSTOMER_CHOSE])->save();

        $this->forget($previous);
    }

    private function forget(?string $path): void
    {
        if ($path) {
            DB::afterCommit(fn () => Storage::disk('public')->delete($path));
        }
    }
}
