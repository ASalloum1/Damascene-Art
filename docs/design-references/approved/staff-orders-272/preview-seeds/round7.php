<?php
// Run from backend/ after round4.php, against a fresh preview database only.
// #272 round 7: one online order with two different products, one sourced from the central
// warehouse and one from a branch, placed through the real checkout and allocator.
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
  $actor=Customer::whereHas('user', fn($q)=>$q->where('email','customer3@example.com'))->firstOrFail();
  $warehouse=Store::where('system_key','central-warehouse')->firstOrFail();
  $downtown=Store::whereName('Damascene Art Downtown')->firstOrFail();
  $hanging=Product::whereName('Wall Hanging')->firstOrFail();   // stocked only in the warehouse below
  $lantern=Product::whereName('Damascus Lantern')->firstOrFail(); // stocked only in Downtown
  // Warehouse stock arrives the way round4 tops up branches; the online grant and source
  // visibility go through the online manager's inventory service.
  $bal=StoreStockBalance::firstOrCreate(['product_id'=>$hanging->id,'store_id'=>$warehouse->id],['quantity'=>0,'reserved_quantity'=>0]);
  if ($bal->quantity - $bal->reserved_quantity < 4) $bal->increment('quantity', 4 - ($bal->quantity - $bal->reserved_quantity));
  $online=app(OnlineInventoryService::class);
  $online->setSourceEnabled($warehouse->id,true);
  $online->setSourceEnabled($downtown->id,true);
  $online->setWarehouseAllowance($hanging->id,2);
  $online->setProductSourceVisible($hanging->id,$warehouse->id,true);
  $online->setProductSourceVisible($lantern->id,$downtown->id,true);
  $carts=app(ProductCartService::class);
  $carts->store($actor,$hanging->id,1);
  $carts->store($actor,$lantern->id,1);
  $cart=app(CustomerPortalService::class)->checkout($actor,['payment_method'=>'cash_on_delivery']);
  $id=$cart['id'];
  $sources=[];
  foreach (app(OnlineOrderFulfillmentService::class)->onlineOrder($id)['items'] as $item) {
    foreach ($item['allocations'] as $a) {
      $sources[]=$item['product_name'].' <- '.$a['source']['name'].' x'.$a['quantity'];
    }
  }
  echo "multi_product=$id\n".implode("\n",$sources)."\n";
  $names=array_map(fn($s)=>explode(' <- ',$s)[1],$sources);
  if (!preg_grep('/المستودع المركزي/',$names) || !preg_grep('/Downtown|Coast/',$names)) throw new Exception('Expected one warehouse and one branch source');
});
