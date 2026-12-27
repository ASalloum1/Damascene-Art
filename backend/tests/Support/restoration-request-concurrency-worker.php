<?php

/**
 * One of several processes that send the same request at the same moment, like a button pressed twice:
 * <customer ID> <when to start, in seconds> <restoration ID>
 * <customer ID> <when to start, in seconds> <request key> <photo>
 * It prints "new" or "again", and the request's number.
 */

use App\Models\Customer;
use App\Services\restorations\RestorationRequestService;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Http\UploadedFile;

require dirname(__DIR__, 2).'/vendor/autoload.php';
$app = require dirname(__DIR__, 2).'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

[, $customerId, $start, $source] = $argv;
$customer = Customer::query()->findOrFail((int) $customerId);
$requests = app(RestorationRequestService::class);
time_sleep_until((float) $start);

$sent = isset($argv[4])
    ? $requests->sendPhoto($customer, $source, new UploadedFile($argv[4], 'photo.jpg', test: true), 'The lid is broken.')
    : $requests->sendRestoration($customer, (int) $source, null);
fwrite(STDOUT, ($sent->wasRecentlyCreated ? 'new ' : 'again ').$sent->id);
