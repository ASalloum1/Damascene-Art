<?php

namespace App\Services\search;

use RuntimeException;

/** The search engine is stopped, too slow, broken or busy: the same request can work later. */
final class SearchEngineUnavailable extends RuntimeException {}
