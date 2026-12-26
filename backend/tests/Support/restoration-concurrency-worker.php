<?php

/**
 * One of several processes that act for the same customer at the same moment:
 * <customer ID> <photo> <mask> <when to start, in seconds> <once|until the day's limit>
 * It prints how each of its pictures was answered. A picture that was taken is deleted again when it goes on.
 */

use App\Exceptions\RestorationRefused;
use App\Models\Customer;
use App\Services\restorations\RestorationService;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Http\UploadedFile;

require dirname(__DIR__, 2).'/vendor/autoload.php';
$app = require dirname(__DIR__, 2).'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

[, $customerId, $photo, $mask, $start, $mode] = $argv;
$customer = Customer::query()->findOrFail((int) $customerId);
$restorations = app(RestorationService::class);
time_sleep_until((float) $start);

do {
    try {
        $sent = $restorations->send($customer, new UploadedFile($photo, 'photo.jpg', test: true), new UploadedFile($mask, 'mask.png', test: true));
        $answer = 'taken';
        if ($mode !== 'once') {
            $restorations->delete($customer, $sent->id);
        }
    } catch (RestorationRefused $refusal) {
        $answer = $refusal->errorCode;
        usleep(random_int(1000, 20000));
    }
    fwrite(STDOUT, $answer.PHP_EOL);
} while ($mode !== 'once' && $answer !== 'daily_limit_reached');
