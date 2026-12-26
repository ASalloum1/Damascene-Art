<?php

namespace App\Services\restorations;

/** What the engine said about one picture. */
final readonly class EngineAnswer
{
    /** It took the picture (`jobId`), or still works on it. */
    public const RUNNING = 'running';

    /** It works on another picture. */
    public const BUSY = 'busy';

    /** It does not know this job: it was restarted, and its jobs live in memory. */
    public const UNKNOWN = 'unknown';

    /** No usable answer: it is down, not set up, or refuses our key. */
    public const UNAVAILABLE = 'unavailable';

    public const READY = 'ready';

    public const CORNERS_NOT_FOUND = 'corners_not_found';

    public const DAMAGE_TOO_LARGE = 'damage_too_large';

    public const IMAGE_UNSUITABLE = 'image_unsuitable';

    /** Its own fault or ours, never the photo's. */
    public const ERROR = 'error';

    private const DONE = [self::READY, self::CORNERS_NOT_FOUND, self::DAMAGE_TOO_LARGE, self::IMAGE_UNSUITABLE, self::ERROR];

    /**
     * @param  ?string  $detail  the engine's own reason, for the log only
     * @param  ?float  $damageShare  the damaged share of the box's lid, 0..1, when it found the lid
     */
    public function __construct(
        public string $code,
        public ?string $detail = null,
        public ?string $jobId = null,
        public ?float $damageShare = null,
    ) {}

    /** The end of a job or the refusal of a picture; a code we do not know is a fault. */
    public static function end(mixed $answer): self
    {
        $code = $answer['code'] ?? null;
        $detail = $answer['detail'] ?? null;
        $share = $answer['damage_share'] ?? null;

        return new self(
            in_array($code, self::DONE, true) ? $code : self::ERROR,
            is_string($detail) ? $detail : null,
            damageShare: is_numeric($share) ? min(1.0, max(0.0, (float) $share)) : null,
        );
    }
}
