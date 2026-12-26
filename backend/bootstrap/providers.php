<?php

use App\ApiDocs\ApiDocsServiceProvider;
use App\Providers\AppServiceProvider;
use App\Providers\MailServiceProvider;

return [
    ApiDocsServiceProvider::class,
    AppServiceProvider::class,
    MailServiceProvider::class,
];
