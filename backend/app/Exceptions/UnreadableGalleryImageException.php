<?php

namespace App\Exceptions;

use RuntimeException;

/** A gallery image's file in public storage is missing, too large, or not a supported image. */
class UnreadableGalleryImageException extends RuntimeException {}
