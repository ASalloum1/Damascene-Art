<?php

return [
    'default_rates' => [
        'standard' => 35,
        'express' => 65,
    ],

    // Keys are normalized "country|city" pairs; the wildcard city permits a
    // country-wide override. Leave destinations unlisted to use the defaults.
    'destination_rates' => [],
];
