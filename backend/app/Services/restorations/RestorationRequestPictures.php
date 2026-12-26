<?php

namespace App\Services\restorations;

use App\Models\Restoration;
use App\Models\SpecialOrder;
use Symfony\Component\HttpFoundation\Response;

/**
 * The pictures of the restoration requests (#415, ADR 0061). They are the request's own: deleting the
 * customer's restoration, which it was sent from, leaves them alone.
 */
class RestorationRequestPictures extends PictureFolders
{
    /** Beside the restorations' directory, not in it: there a folder without a restoration gets deleted. */
    private const ROOT = 'restoration-requests';

    public const ORIGINAL = 'original';

    public const MARKED = 'marked';

    public const PROPOSAL = 'proposal';

    /** In the order the store looks at them. */
    public const KINDS = [self::ORIGINAL, self::MARKED, self::PROPOSAL];

    public function __construct(private readonly RestorationPictures $restorations) {}

    /**
     * Copies of the restoration's photo and of its proposal, and the damage drawn on the photo.
     *
     * @return ?array<string, string> contents by kind, or null when its files are gone
     */
    public function of(Restoration $restoration): ?array
    {
        $photo = $this->restorations->photo($restoration);
        $mask = $this->restorations->mask($restoration);
        $proposal = $this->restorations->proposal($restoration);
        if ($photo === null || $mask === null || $restoration->proposal !== null && $proposal === null) {
            return null;
        }

        return array_filter([
            self::ORIGINAL => $photo,
            self::MARKED => MarkedPhoto::draw($photo, $mask),
            self::PROPOSAL => $proposal,
        ]);
    }

    /**
     * @param  array<string, string>  $pictures  contents by kind
     * @return string the new folder's name
     */
    public function store(array $pictures): string
    {
        return $this->putInNewFolder(array_combine(array_map($this->file(...), array_keys($pictures)), $pictures));
    }

    /**
     * To somebody who may see the request; the caller has checked that. An ordinary custom order or a wholesale
     * request has no folder, so nothing is found for it.
     */
    public function response(SpecialOrder $request, string $kind): Response
    {
        $path = self::ROOT.'/'.$request->pictures_folder.'/'.$this->file($kind);
        if (! $this->disk()->exists($path)) {
            return response()->json(['message' => 'This request has no such picture.'], 404);
        }

        // BootstrapPortalSession keeps it out of every cache, like all answers to a signed-in person.
        return $this->disk()->response($path, headers: ['X-Content-Type-Options' => 'nosniff']);
    }

    protected function root(): string
    {
        return self::ROOT;
    }

    protected function hasOwner(string $folder): bool
    {
        return SpecialOrder::query()->where('pictures_folder', $folder)->exists();
    }

    private function file(string $kind): string
    {
        return $kind.'.jpg';
    }
}
