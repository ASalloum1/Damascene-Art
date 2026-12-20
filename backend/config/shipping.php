<?php

return [
    'default_rates' => [
        'standard' => 35,
        'express' => 65,
    ],

    // Keys use lowercase "country name|city" (English or Arabic). A wildcard city permits a
    // country-wide override. Leave destinations unlisted to use the defaults.
    'destination_rates' => [],
];
