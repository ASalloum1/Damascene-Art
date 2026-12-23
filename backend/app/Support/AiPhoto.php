<?php

namespace App\Support;

/** The photo a person sends to photo search or scene generation. */
class AiPhoto
{
    /**
     * 10 MB, for `max:` rules. Kept by hand in step with frontend/shared/aiPhoto.mjs, the two
     * Python services (scene-generation/app/config.py, visual-search/app/api/routes.py) and the
     * messages that name the size.
     */
    public const MAX_KILOBYTES = 10240;
}
