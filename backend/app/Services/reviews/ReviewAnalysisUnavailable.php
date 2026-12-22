<?php

namespace App\Services\reviews;

use RuntimeException;

/** No emotion model can answer now; the review stays pending analysis (ADR 0033). */
class ReviewAnalysisUnavailable extends RuntimeException {}
