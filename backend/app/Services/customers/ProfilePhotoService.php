<?php

namespace App\Services\customers;

use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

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

    /**
     * Stores the new photo first, then deletes the one it replaces. The public disk returns
     * false on a failed write instead of throwing, so that stops here and the old photo stays.
     */
    public function replace(User $user, UploadedFile $photo): void
    {
        $previous = $user->profile_photo_path;
        $path = $photo->store(self::DIRECTORY, 'public');
        if (! is_string($path) || $path === '') {
            throw new HttpException(503, 'The profile photo could not be stored.');
        }

        try {
            $user->forceFill(['profile_photo_path' => $path])->save();
        } catch (Throwable $exception) {
            Storage::disk('public')->delete($path);

            throw $exception;
        }

        if ($previous && $previous !== $path) {
            Storage::disk('public')->delete($previous);
        }
    }

    public function remove(User $user): void
    {
        $previous = $user->profile_photo_path;
        $user->forceFill(['profile_photo_path' => null])->save();

        if ($previous) {
            Storage::disk('public')->delete($previous);
        }
    }
}
