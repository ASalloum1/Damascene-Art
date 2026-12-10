<?php

namespace App\Support;

/**
 * The support conversation limits, read by the conversation validation and sent
 * with the staff review list, whose board starts conversations about a review (#96).
 */
final class SupportConversationRules
{
    public const SUBJECT_MAX = 255;

    public const BODY_MAX = 5000;
}
