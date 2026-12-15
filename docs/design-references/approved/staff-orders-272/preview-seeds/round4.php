<?php
// Run from backend/ against a fresh preview database only.
use App\Models\{Cart,Customer,Product,Store,StoreStockBalance,User};
use App\Services\customers\{CustomerPortalService,ProductCartService};
use App\Services\online\OnlineOrderFulfillmentService;
use App\Services\returns\{CustomerReturnService,CustomerReturnRequestService,DamagedInventoryService};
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
  // Restore the CatalogSeeder images overwritten by the unrelated gallery fixture.
  foreach (['Mosaic Mirror'=>'mosaic-mirror.jpg','Copper Tray'=>'copper-tray.jpg'] as $name=>$photo) {
    if (!is_file(storage_path('app/public/'.$photo))) throw new Exception('Missing seeded catalog photo');
    Product::whereName($name)->update(['image'=>'/storage/'.$photo]);
  }
  $customer=fn($n)=>Customer::whereHas('user', fn($q)=>$q->where('email',"customer$n@example.com"))->firstOrFail();
  $user=fn($name)=>User::whereEmail("$name@example.com")->firstOrFail();
  $branch=Store::whereName('Damascene Art Downtown')->firstOrFail();
  $order=Cart::whereCustomerId($customer(1)->id)->whereStatus('completed')->whereHas('productCarts')->firstOrFail();
  $line=$order->productCarts->first();
  $item=['product_cart_id'=>$line->id,'unit_ordinal'=>1,'reason'=>'arrival_damage'];
  app(CustomerReturnRequestService::class)->submit($customer(1),$order->id,['items'=>[$item]]);
  $order->refresh();
  $returns=app(CustomerReturnService::class);
  $opened=$returns->lookupOrder($order->order_number,$branch);
  $linked=$opened['return_request'];
  $returns->createDraft($branch,$user('manager1'),['order_number'=>$order->order_number,'return_request_id'=>$linked['id'],
    'items'=>[$item+['decision'=>'accepted_damaged','return_request_item_id'=>$linked['items'][0]['id']],
    ['product_cart_id'=>$line->id,'unit_ordinal'=>2,'reason'=>'customer_preference','decision'=>'accepted_sellable']]]);
  echo "receipt=$order->order_number\n";

  $orders=app(OnlineOrderFulfillmentService::class);
  $fulfillAndShip=function (int $id) use ($orders,$user): void {
    foreach ($orders->onlineOrder($id)['items'] as $product) {
      foreach ($product['allocations'] as $a) {
        if ($a['status']==='received') continue;
        $source=Store::findOrFail($a['source']['id']);
        $staff=match($source->name) {
          'Damascene Art Downtown'=>$user('manager1'),
          'Damascene Art Coast'=>$user('manager2'),
          default=>$user('admin'),
        };
        $orders->handoff($source,$a['id'],$staff);
        $orders->receive($id,$a['id'],$user('online.manager'));
      }
    }
    $orders->shipOrder($id,$user('online.manager'));
  };

  foreach ([1=>'shipped',2=>'ready',3=>'reserved'] as $n=>$stage) {
    $actor=$customer($n);
    app(ProductCartService::class)->store($actor,Product::whereName('Mosaic Mirror')->firstOrFail()->id,1);
    $cart=app(CustomerPortalService::class)->checkout($actor,['payment_method'=>'cash_on_delivery']);
    $id=$cart['id'];
    echo "$stage=$id\n";
    if ($stage==='reserved') continue;
    if ($stage==='shipped') {
      $fulfillAndShip($id);
    } else {
      foreach ($orders->onlineOrder($id)['items'] as $product) {
        foreach ($product['allocations'] as $a) {
          if ($a['status']==='received') continue;
          $source=Store::findOrFail($a['source']['id']);
          $staff=match($source->name) {
            'Damascene Art Downtown'=>$user('manager1'),
            'Damascene Art Coast'=>$user('manager2'),
            default=>$user('admin'),
          };
          $orders->handoff($source,$a['id'],$staff);
          $orders->receive($id,$a['id'],$user('online.manager'));
        }
      }
    }
  }

  // Round 4: seed a real completed order with a confirmed return visit that pays one unit
  // and leaves a second unit as an open promised return so "قطع موعودة" and "المبالغ المدفوعة" show real data.
  $tray=Product::whereName('Copper Tray')->firstOrFail();
  $actor2=$customer(2);
  app(ProductCartService::class)->store($actor2,$tray->id,2);
  $deliveredCart=app(CustomerPortalService::class)->checkout($actor2,['payment_method'=>'cash_on_delivery']);
  $deliveredId=$deliveredCart['id'];
  $fulfillAndShip($deliveredId);
  Cart::whereKey($deliveredId)->update(['status'=>'completed']);
  $deliveredOrder=Cart::with('productCarts')->findOrFail($deliveredId);
  $deliveredLine=$deliveredOrder->productCarts->firstOrFail();
  app(CustomerReturnRequestService::class)->submit($actor2,$deliveredOrder->id,['items'=>[
    ['product_cart_id'=>$deliveredLine->id,'unit_ordinal'=>1,'reason'=>'customer_preference'],
    ['product_cart_id'=>$deliveredLine->id,'unit_ordinal'=>2,'reason'=>'arrival_damage'],
  ]]);
  $opened2=$returns->lookupOrder($deliveredOrder->order_number,$branch);
  $linked2=$opened2['return_request'];
  $reqItemsByOrdinal=[];
  foreach ($linked2['items'] as $ri) {
    $reqItemsByOrdinal[(int)$ri['unit_ordinal']]=$ri['id'];
  }
  $draft2=$returns->createDraft($branch,$user('manager1'),[
    'order_number'=>$deliveredOrder->order_number,
    'return_request_id'=>$linked2['id'],
    'items'=>[
      [
        'product_cart_id'=>$deliveredLine->id,
        'unit_ordinal'=>1,
        'reason'=>'customer_preference',
        'decision'=>'accepted_sellable',
        'return_request_item_id'=>$reqItemsByOrdinal[1],
      ],
      [
        'product_cart_id'=>$deliveredLine->id,
        'unit_ordinal'=>2,
        'reason'=>'arrival_damage',
        'decision'=>'promised',
        'note'=>'سيُحضر الزبون القطعة الثانية إلى الفرع خلال يومين',
        'return_request_item_id'=>$reqItemsByOrdinal[2],
      ],
    ],
  ]);
  $confirmed=$returns->confirmVisit($branch,$user('manager1'),$draft2['id'],[
    'preview_fingerprint'=>$draft2['preview_fingerprint'],
    'actual_paid'=>$draft2['due_amount'],
  ]);
  echo "promised_order=$deliveredOrder->order_number\n";
  echo "confirmed_paid={$confirmed['actual_paid']}\n";

  // Round 5: seed 5 real damaged-inventory units across different products, reasons, and quantities
  // through DamagedInventoryService so /store/returns?variant=D&section=damage shows realistic records.
  $coast=Store::whereName('Damascene Art Coast')->firstOrFail();
  $damageSvc=app(DamagedInventoryService::class);
  $ensureStock=function (Store $store, Product $product, int $minQty): void {
    $bal=StoreStockBalance::firstOrCreate(
      ['product_id'=>$product->id,'store_id'=>$store->id],
      ['quantity'=>0,'reserved_quantity'=>0],
    );
    $available=$bal->quantity - $bal->reserved_quantity;
    if ($available < $minQty) {
      $bal->increment('quantity', $minQty - $available);
    }
  };
  $damageSeeds=[
    [$branch, $user('manager1'), 'Damascus Lantern', 1, 'in_store_damage', 'كسر بسيط في زجاج الفانوس أثناء الترتيب على الرف'],
    [$branch, $user('manager1'), 'Ceramic Vase', 2, 'handling_damage', 'شرخ في الحافة العلوية أثناء النقل الداخلي'],
    [$coast, $user('manager2'), 'Wooden Box', 1, 'other', 'خدش في الصدف يحتاج صيانة وتلميع'],
    [$branch, $user('manager1'), 'Mosaic Mirror', 1, 'in_store_damage', 'فكّ بسيط في الإطار الجانبي وتم استلامها بعد الإصلاح'],
  ];
  $createdDamageIds=[];
  foreach ($damageSeeds as [$s, $actor, $productName, $qty, $reason, $note]) {
    $prod=Product::whereName($productName)->firstOrFail();
    $ensureStock($s, $prod, $qty + 2);
    $res=$damageSvc->classifyInStoreDamage($s, $actor, $prod->id, $qty, $reason, $note);
    foreach ($res['items'] ?? [] as $u) {
      $createdDamageIds[]=$u['id'];
    }
  }
  // Mark the last Mosaic Mirror unit as repaired & restocked so both statuses appear in the register.
  if (!empty($createdDamageIds)) {
    $lastId=end($createdDamageIds);
    $damageSvc->receiveRepair($branch, $user('manager1'), (int)$lastId, 'تم تثبيت الإطار وفحص المرآة وإعادتها للعرض');
  }
  echo "damaged_units=".count($createdDamageIds)."\n";
});
