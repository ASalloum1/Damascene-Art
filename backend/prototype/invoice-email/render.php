<?php

/**
 * PROTOTYPE: places two orders through the real checkout on a copy of the owner-photo dataset, and
 * writes every email of every design to a folder. preview.mjs prepares the copy and runs this.
 */

use App\Mail\OrderInvoiceMail;
use App\Models\Address;
use App\Models\Cart;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Services\customers\CustomerPortalService;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\View;
use Prototype\InvoiceEmail\ShortSampleMail;

require __DIR__.'/../../vendor/autoload.php';
require __DIR__.'/ShortSampleMail.php';
$app = require __DIR__.'/../../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

[$temporary, $photos, $out] = [getenv('PREVIEW_DIR'), getenv('PREVIEW_PHOTOS'), getenv('PREVIEW_OUT')];
if (! $temporary || ! str_starts_with((string) config('database.connections.sqlite.database'), $temporary) || ! str_starts_with(storage_path(), $temporary)) {
    fwrite(STDERR, "render.php: the database and the storage must be inside the preview's temporary folder.\n");
    exit(1);
}

// The owner's names and photos. The dataset gives every product the price 100 and no English name,
// so the copy gets different prices and the English names a manager would type.
$prepare = function (int $id, float $price, ?string $english, bool $photo = true) use ($photos): Product {
    $product = Product::query()->findOrFail($id);
    $path = $product->productImages()->firstOrFail()->image_path;
    Storage::disk('public')->put($path, file_get_contents("{$photos}/{$path}"));
    $product->forceFill([
        'new_price' => $price, 'old_price' => $price, 'name_en' => $english,
        'image' => $photo ? Storage::disk('public')->url($path) : null,
    ])->save();
    StoreStockBalance::query()->updateOrCreate(
        ['product_id' => $id, 'store_id' => Store::query()->where('kind', 'online')->value('id')],
        ['quantity' => 5],
    );

    return $product;
};

$order = function (Customer $customer, array $person, array $address, array $lines, ?string $coupon): Cart {
    $customer->user->forceFill($person)->save();
    Cart::query()->where('customer_id', $customer->id)->where('status', 'in-progres')->update(['status' => 'cancelled']);
    $cart = Cart::query()->create(['customer_id' => $customer->id, 'status' => 'in-progres', 'coupon_name' => $coupon]);
    foreach ($lines as [$product, $count]) {
        ProductCart::query()->create([
            'cart_id' => $cart->id, 'product_id' => $product->id, 'count' => $count, 'sum_price' => $product->new_price * $count,
        ]);
    }
    $saved = Address::query()->create(['customer_id' => $customer->id, ...$address]);
    app(CustomerPortalService::class)->checkout($customer, [
        ...$person, 'address_id' => $saved->id, 'shipping_type' => 'standard', 'payment_method' => 'cash_on_delivery',
    ]);

    return $cart->fresh();
};

[$first, $second] = Customer::query()->with('user')->orderBy('id')->take(2)->get()->all();
$orders = [
    'syria' => $order(
        $first,
        ['first_name' => 'رنا', 'last_name' => 'الخطيب', 'phone' => '0999000111'],
        ['country' => 'SY', 'city' => 'دمشق', 'street' => 'شارع القصاع، بناء 12، الطابق 3'],
        [
            [$prepare(42, 185.50, 'Mother-of-pearl box 1'), 1],
            [$prepare(60, 92.75, 'Mosaic box 1'), 2],
            [$prepare(33, 64, 'Qashani plate 1'), 1],
            [$prepare(170, 78.25, null), 3],
            [$prepare(146, 38, 'Tissue box 1', photo: false), 1],
        ],
        'WELCOME10',
    ),
    'abroad' => $order(
        $second,
        ['first_name' => 'Omar', 'last_name' => 'Haddad', 'phone' => '+49 30 000000'],
        ['country' => 'DE', 'city' => 'Berlin', 'street' => 'Musterstraße 12', 'zip_code' => '10115'],
        [
            [$prepare(119, 1240, 'Backgammon table with mother-of-pearl inlay 1'), 1],
            [$prepare(57, 210.50, 'Box 1'), 1],
            [$prepare(196, 146, 'Copper dallah 1'), 2],
        ],
        null,
    ),
];

View::addLocation(__DIR__);
$report = [];
foreach (['A', 'B', 'C'] as $design) {
    config(['mail.invoice_design' => strtolower($design)]);
    foreach (['ar', 'en'] as $language) {
        foreach ($orders as $where => $placed) {
            foreach (['invoice', 'short'] as $kind) {
                // The page shows each order in both languages. A real order has only its own.
                $placed->forceFill(['language' => $language])->save();
                Mail::send($kind === 'invoice'
                    ? new OrderInvoiceMail($placed)
                    : (new ShortSampleMail($placed->order_number, $placed->id))->to('customer@example.com')->locale($language));
                $sent = Mail::mailer()->getSymfonyTransport()->messages()->last();
                $email = $sent->getOriginalMessage();
                $html = $email->getHtmlBody();
                $size = ['html_kb' => round(strlen($html) / 1024, 1), 'message_kb' => round(strlen($sent->toString()) / 1024)];
                // A browser cannot open the pictures inside an email, so the page gets them in place.
                foreach ($email->getAttachments() as $picture) {
                    $html = str_replace('cid:'.$picture->getContentId(), 'data:image/jpeg;base64,'.base64_encode($picture->getBody()), $html);
                }
                $name = "{$design}-{$language}-{$where}-{$kind}";
                file_put_contents("{$out}/{$name}.html", $html);
                $report[$name] = ['subject' => $email->getSubject(), ...$size, 'unreplaced' => substr_count($html, 'cid:')];
            }
        }
    }
}
file_put_contents("{$out}/emails.json", json_encode($report, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
echo count($report)." emails\n";
