<?php

namespace App\Exceptions;

use RuntimeException;

/** The visual-search service is unconfigured, unreachable, or answered without a usable result. */
class VisualSearchUnavailableException extends RuntimeException {}
