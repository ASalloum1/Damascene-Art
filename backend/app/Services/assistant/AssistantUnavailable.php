<?php

namespace App\Services\assistant;

use RuntimeException;

/** Another attempt at this question cannot help (ADR 0025). Never carry the upstream body. */
final class AssistantUnavailable extends RuntimeException {}
