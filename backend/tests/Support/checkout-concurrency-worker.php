<?php

use App\Exceptions\StockUnavailableException;
use App\Models\Customer;
use App\Services\customers\CustomerPortalService;
use Illuminate\Contracts\Console\Kernel;

require dirname(__DIR__, 2).'/vendor/autoload.php';
$app = require dirname(__DIR__, 2).'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

try {
    $customer = Customer::query()->findOrFail((int) ($argv[1] ?? 0));
    app(CustomerPortalService::class)->checkout($customer, [
        'first_name' => 'Rama',
        'last_name' => 'Ali',
        'phone' => '0999555555',
        'shipping_type' => 'standard',
        'payment_method' => 'cash_on_delivery',
    ]);
    fwrite(STDOUT, 'placed');
} catch (StockUnavailableException) {
    fwrite(STDOUT, 'unavailable');
} catch (Throwable $exception) {
    fwrite(STDERR, $exception::class.': '.$exception->getMessage().PHP_EOL);
    exit(1);
}
