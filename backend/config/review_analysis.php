<?php

/*
 * Review emotion analysis (ADR 0033). The staff review screens render the
 * emotion list and the follow-up flags from here, so changing either needs no
 * change in the screens.
 */

$list = static fn (string $value): array => array_values(array_filter(array_map('trim', explode(',', $value))));

return [
    // The emotions the analyser reports, in the order the screens list them.
    'emotions' => $list((string) env('REVIEW_ANALYSIS_EMOTIONS', 'anger,disgust,sadness,fear,surprise,joy')),

    // A review with any of these emotions needs follow-up: a team member contacts the customer (owner's rule 1 on #122).
    'follow_up' => $list((string) env('REVIEW_FOLLOW_UP_EMOTIONS', 'anger,disgust,sadness')),
];
