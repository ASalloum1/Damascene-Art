<?php
// Run from backend/ after round4.php (round7.php optional), against a fresh preview database only.
// #272 round 8: one online order with five products, two of them split across sources, placed
// through the real cart, checkout and allocator. Stock is shaped so only the intended plan fits:
//   Gift Basket x3        = central warehouse 1 + Downtown 2
//   Ramadan Candle Set x2 = Downtown 1 + Coast 1
//   Damascus Lantern x1 (Downtown), Copper Tray x1 (Downtown), Wooden Box x1 (Coast)
use App\Models\{Customer,Product,Store,StoreStockBalance};
use App\Services\customers\{CustomerPortalService,ProductCartService};
use App\Services\online\{OnlineInventoryService,OnlineOrderFulfillmentService};
use Illuminate\Support\Facades\DB;
require 'vendor/autoload.php';
$path=realpath($argv[1]);
// Any preview .sqlite outside the checkout; never a database inside the repository.
$repo=dirname(__DIR__,5);
if (!$path || str_starts_with($path,$repo.DIRECTORY_SEPARATOR) || !str_ends_with($path,'.sqlite')) throw new Exception('Expected a preview database outside the repository');
foreach (['APP_ENV'=>'testing','APP_KEY'=>'base64:'.base64_encode(random_bytes(32)),'DB_CONNECTION'=>'sqlite','DB_DATABASE'=>$path,'BROADCAST_CONNECTION'=>'log','CACHE_STORE'=>'array','QUEUE_CONNECTION'=>'sync','MAIL_MAILER'=>'array','LOG_CHANNEL'=>'errorlog'] as $name=>$value) {
  putenv("$name=$value"); $_SERVER[$name]=$_ENV[$name]=$value;
}
$app=require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
if (DB::connection()->getDatabaseName()!==$path || !$app->environment('testing')) throw new Exception('Preview database mismatch');
DB::transaction(function () {
  $warehouse=Store::where('system_key','central-warehouse')->firstOrFail();
  $downtown=Store::whereName('Damascene Art Downtown')->firstOrFail();
  $coast=Store::whereName('Damascene Art Coast')->firstOrFail();
  $product=fn($name)=>Product::whereName($name)->firstOrFail();
  $basket=$product('Gift Basket'); $candles=$product('Ramadan Candle Set');
  $lantern=$product('Damascus Lantern'); $tray=$product('Copper Tray'); $box=$product('Wooden Box');
  // The split products start with no stock rows anywhere, so these rows are their only stock.
  foreach ([$basket,$candles] as $p) {
    if (StoreStockBalance::where('product_id',$p->id)->exists()) throw new Exception("$p->name already has stock rows");
  }
  $exact=fn(Store $s, Product $p, int $qty)=>StoreStockBalance::create(['product_id'=>$p->id,'store_id'=>$s->id,'quantity'=>$qty,'reserved_quantity'=>0]);
  $atLeast=function (Store $s, Product $p, int $qty): void {
    $bal=StoreStockBalance::firstOrCreate(['product_id'=>$p->id,'store_id'=>$s->id],['quantity'=>0,'reserved_quantity'=>0]);
    $free=$bal->quantity - $bal->reserved_quantity;
    if ($free < $qty) $bal->increment('quantity', $qty - $free);
  };
  $exact($warehouse,$basket,1); $exact($downtown,$basket,2);
  $exact($downtown,$candles,1); $exact($coast,$candles,1);
  $atLeast($downtown,$lantern,1); $atLeast($downtown,$tray,1); $atLeast($coast,$box,1);

  $online=app(OnlineInventoryService::class);
  foreach ([$warehouse,$downtown,$coast] as $s) $online->setSourceEnabled($s->id,true);
  $online->setWarehouseAllowance($basket->id,1);
  foreach ([[$basket,$warehouse],[$basket,$downtown],[$candles,$downtown],[$candles,$coast],[$lantern,$downtown],[$tray,$downtown],[$box,$coast]] as [$p,$s]) {
    $online->setProductSourceVisible($p->id,$s->id,true);
  }

  $actor=Customer::whereHas('user', fn($q)=>$q->where('email','customer1@example.com'))->firstOrFail();
  $carts=app(ProductCartService::class);
  foreach ([[$basket,3],[$candles,2],[$lantern,1],[$tray,1],[$box,1]] as [$p,$qty]) $carts->store($actor,$p->id,$qty);
  $cart=app(CustomerPortalService::class)->checkout($actor,['payment_method'=>'cash_on_delivery']);
  $id=$cart['id'];

  $got=[];
  foreach (app(OnlineOrderFulfillmentService::class)->onlineOrder($id)['items'] as $item) {
    $parts=[];
    foreach ($item['allocations'] as $a) $parts[$a['source']['name']]=($parts[$a['source']['name']] ?? 0)+(int)$a['quantity'];
    ksort($parts);
    $got[$item['product_name']]=$parts;
  }
  $want=[
    'Gift Basket'=>[$warehouse->name=>1,$downtown->name=>2],
    'Ramadan Candle Set'=>[$downtown->name=>1,$coast->name=>1],
    'Damascus Lantern'=>[$downtown->name=>1],
    'Copper Tray'=>[$downtown->name=>1],
    'Wooden Box'=>[$coast->name=>1],
  ];
  foreach ($want as &$parts) ksort($parts);
  unset($parts);
  ksort($got); ksort($want);
  foreach ($got as $name=>$parts) echo "  $name: ".implode(' + ',array_map(fn($s,$q)=>"$s x$q",array_keys($parts),$parts))."\n";
  if ($got!==$want) throw new Exception('Allocator did not produce the expected splits');
  echo "multi_source=$id\n";
});
