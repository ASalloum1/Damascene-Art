<?php

namespace App\Services\restorations;

use App\Models\Restoration;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/** The pictures of the restorations. */
class RestorationPictures extends PictureFolders
{
    private const ROOT = 'restorations';

    private const PHOTO = 'photo.jpg';

    private const MASK = 'mask.png';

    /** @return string the new folder's name */
    public function store(UprightPhoto $photo, DamageMask $mask): string
    {
        return $this->putInNewFolder([self::PHOTO => $photo->jpeg, self::MASK => $mask->png]);
    }

    /** The photo as it goes to the engine, or null when the file is gone. */
    public function photo(Restoration $restoration): ?string
    {
        return $this->disk()->get($this->path($restoration, 'photo'));
    }

    /** The painted damage as it goes to the engine, or null when the file is gone. */
    public function mask(Restoration $restoration): ?string
    {
        return $this->disk()->get($this->path($restoration, 'mask'));
    }

    /** The restored box, or null when the engine made none or the file is gone. */
    public function proposal(Restoration $restoration): ?string
    {
        $path = $this->path($restoration, 'proposal');

        return $path === null ? null : $this->disk()->get($path);
    }

    /**
     * @param  string  $picture  the engine's PNG; a JPEG of it is a quarter as large on the customer's phone
     * @return ?string the new file's name, or null when that is no picture of the photo's size
     */
    public function storeProposal(Restoration $restoration, string $picture): ?string
    {
        $image = @imagecreatefromstring($picture);
        if (! $image || imagesx($image) !== $restoration->width || imagesy($image) !== $restoration->height) {
            return null;
        }
        $file = 'proposal-'.Str::random(12).'.jpg';
        $this->put($restoration->folder, $file, UprightPhoto::jpeg($image));

        return $file;
    }

    /** A proposal that nobody waits for any more. Storing it may have made the folder of a deleted restoration again. */
    public function deleteProposal(Restoration $restoration, string $file): void
    {
        if (Restoration::query()->whereKey($restoration->id)->exists()) {
            $this->disk()->delete(self::ROOT.'/'.$restoration->folder.'/'.$file);
        } else {
            $this->delete($restoration->folder);
        }
    }

    /** To the restoration's owner. */
    public function response(Restoration $restoration, string $kind): Response
    {
        return $this->answerWith($this->path($restoration, $kind));
    }

    /** @return ?string its path on the private disk, or null when the restoration has no such picture */
    private function path(Restoration $restoration, string $kind): ?string
    {
        $file = match ($kind) {
            'photo' => self::PHOTO,
            'mask' => self::MASK,
            'proposal' => $restoration->proposal,
        };

        return $file === null ? null : self::ROOT.'/'.$restoration->folder.'/'.$file;
    }

    protected function root(): string
    {
        return self::ROOT;
    }

    protected function hasOwner(string $folder): bool
    {
        return Restoration::query()->where('folder', $folder)->exists();
    }
}
