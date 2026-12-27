<?php

namespace Tests\Feature\System;

use App\Models\Cart;
use App\Models\ContactUs;
use App\Models\Customer;
use App\Models\OrderItemAllocation;
use App\Models\OrderRefusal;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\ProductRequest;
use App\Models\SpecialOrder;
use App\Models\Store;
use App\Models\StoreStockBalance;
use App\Models\SystemNotification;
use App\Models\TreasuryMovement;
use App\Models\User;
use App\Services\shared\NotificationService;
use App\Support\StaffNotificationKind;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * #179: a staff notification keeps its Arabic text and the values in it, and the English screen
 * writes its own sentence from them. Settlements, support messages and internal messages are checked
 * where their flows are: BranchSettlementSystemTest and tests/Feature/Messaging.
 */
class StaffNotificationTranslationsTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    public function test_a_new_order_keeps_its_number_customer_and_amount(): void
    {
        [, $customer] = $this->createCustomer();

        app(NotificationService::class)->notifyNewOrder($this->order($customer));

        $this->assertNotification(
            'تم استلام طلب جديد من '.$this->isolated('Rama Ali').' بقيمة $1,234.50.',
            ['key' => 'new_order', 'order_number' => 'DA-2043', 'customer' => 'Rama Ali', 'amount' => '1234.50'],
        );
    }

    public function test_a_fulfilment_task_says_whether_it_came_with_the_order(): void
    {
        [, $customer] = $this->createCustomer();
        [, , $branch] = $this->createStoreManagerWithStore();
        $order = $this->order($customer);
        $task = $this->task($order, $branch);
        $later = $this->task($order, $branch);
        $later->update(['fulfillment_status' => 'pending']);

        app(NotificationService::class)->notifyNewOrder($order);
        $this->assertNotification(
            'لديك مهمة تجهيز لهذا الطلب إلى المتجر الإلكتروني.',
            ['key' => 'fulfillment_task', 'order_number' => 'DA-2043', 'with_order' => true],
            ['link' => '/store/fulfillment-tasks?allocation='.$task->id],
        );

        $later->update(['fulfillment_status' => 'reserved']);
        app(NotificationService::class)->notifyFulfillmentAssigned($later);
        $this->assertNotification(
            'أُسندت إلى فرعك مهمة تجهيز لهذا الطلب إلى المتجر الإلكتروني.',
            ['key' => 'fulfillment_task', 'order_number' => 'DA-2043', 'with_order' => false],
            ['link' => '/store/fulfillment-tasks?allocation='.$later->id],
        );
    }

    public function test_a_refused_parcel_keeps_its_order_number(): void
    {
        [, $customer] = $this->createCustomer();
        [$manager, , $branch] = $this->createStoreManagerWithStore();
        $refusal = OrderRefusal::query()->create([
            'cart_id' => $this->order($customer)->id,
            'reason' => 'no_defect',
            'destination_store_id' => $branch->id,
            'refused_by_user_id' => $manager->id,
            'refused_at' => now(),
        ]);

        app(NotificationService::class)->notifyRefusedParcel($refusal);

        $number = $this->code('DA-2043');
        $this->assertNotification(
            'رفض العميل الطلب '.$number.' عند الاستلام، وسيعيد المندوب الطرد إلى فرعك. استلمه وافحص قطعه من «طرود المندوب».',
            ['key' => 'refused_parcel', 'order_number' => 'DA-2043'],
            ['title' => 'طرد مرفوض عند الاستلام '.$number],
        );
    }

    public function test_a_product_request_names_the_branch_and_the_products_in_english_where_they_have_a_name(): void
    {
        [$manager, , $branch] = $this->createStoreManagerWithStore(storeName: 'فرع باب توما');
        $branch->update(['name_en' => 'Bab Touma Branch']);
        $product = $this->createProduct($branch, 'صينية نحاس');
        $product->update(['name_en' => 'Copper Tray']);
        $base = ['requester_id' => $manager->id, 'requester_name' => 'Store Manager', 'store_id' => $branch->id, 'status' => 'pending'];
        $edit = ProductRequest::query()->create([...$base, 'type' => 'modification', 'product_id' => $product->id, 'proposal' => ['name' => 'صينية منقوشة']]);
        $addition = ProductRequest::query()->create([...$base, 'type' => 'addition', 'proposal' => ['name' => 'مبخرة ياسمين']]);

        app(NotificationService::class)->notifyNewProductRequest($edit);
        app(NotificationService::class)->notifyNewProductRequest($addition);

        foreach (['admin' => '/admin/products?tab=requests&request=', 'online-manager' => '/store/products?tab=review-requests&request='] as $audience => $link) {
            $this->assertNotification(
                'طلب تعديل من '.$this->isolated('فرع باب توما').': '.$this->isolated('صينية نحاس').'.',
                ['key' => 'product_request', 'type' => 'modification', 'branch' => 'Bab Touma Branch', 'products' => ['Copper Tray']],
                ['audience' => $audience, 'link' => $link.$edit->id],
            );
            // A proposed product has the name the manager typed only.
            $this->assertNotification(
                'طلب إضافة من '.$this->isolated('فرع باب توما').': '.$this->isolated('مبخرة ياسمين').'.',
                ['key' => 'product_request', 'type' => 'addition', 'branch' => 'Bab Touma Branch', 'products' => ['مبخرة ياسمين']],
                ['audience' => $audience, 'link' => $link.$addition->id],
            );
        }
    }

    public function test_a_contact_message_keeps_its_subject_and_customer_or_says_it_has_none(): void
    {
        [, $customer] = $this->createCustomer();

        app(NotificationService::class)->notifyNewContact($this->contact($customer, 'سؤال عن الشحن'));
        $this->assertNotification(
            'رسالة جديدة بعنوان "'.$this->isolated('سؤال عن الشحن').'" من '.$this->isolated('Rama Ali').'.',
            ['key' => 'contact_message', 'subject' => 'سؤال عن الشحن', 'customer' => 'Rama Ali'],
        );

        $this->travel(2)->days();
        $customer->user->update(['first_name' => '', 'last_name' => '']);
        app(NotificationService::class)->notifyNewContact($this->contact($customer->fresh(), ''));
        $this->assertNotification(
            'رسالة جديدة بدون عنوان من عميل.',
            ['key' => 'contact_message', 'subject' => null, 'customer' => null],
        );
    }

    public function test_a_special_request_keeps_its_type_number_customer_and_organization(): void
    {
        [, $customer] = $this->createCustomer();
        $custom = SpecialOrder::query()->create(['customer_id' => $customer->id, 'type' => 'custom', 'description' => 'صندوق', 'status' => 'new']);
        $wholesale = SpecialOrder::query()->create(['customer_id' => $customer->id, 'type' => 'wholesale', 'organization_name' => 'فندق الياسمين', 'description' => 'هدايا', 'status' => 'new']);

        app(NotificationService::class)->notifyNewSpecialOrder($custom);
        app(NotificationService::class)->notifyNewSpecialOrder($wholesale);

        $this->assertNotification(
            'طلب مخصص جديد #'.$custom->id.' من '.$this->isolated('Rama Ali').'.',
            ['key' => 'special_request', 'type' => 'custom', 'number' => $custom->id, 'customer' => 'Rama Ali', 'organization' => null],
        );
        $this->assertNotification(
            'طلب جملة جديد #'.$wholesale->id.' من '.$this->isolated('Rama Ali').': '.$this->isolated('فندق الياسمين').'.',
            ['key' => 'special_request', 'type' => 'wholesale', 'number' => $wholesale->id, 'customer' => 'Rama Ali', 'organization' => 'فندق الياسمين'],
        );
    }

    public function test_low_stock_keeps_the_english_product_name_and_the_quantity_left(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, 'صينية نحاس', amount: 1);
        $product->update(['name_en' => 'Copper Tray']);

        app(NotificationService::class)->notifyLowStock($product);

        foreach (['admin', 'store-manager'] as $audience) {
            $this->assertNotification(
                'انخفض مخزون المنتج "'.$this->isolated('صينية نحاس').'". الكمية المتبقية: قطعة واحدة.',
                ['key' => 'low_stock', 'product' => 'Copper Tray', 'quantity' => 1],
                ['audience' => $audience],
            );
        }
    }

    /** One row per transfer, title and place: a later step writes over its text and values, and marks it unread. */
    public function test_a_transfer_notification_takes_the_time_and_the_place_of_its_latest_step(): void
    {
        [$senderManager, , $sender] = $this->createStoreManagerWithStore('sender@example.com', 'فرع باب توما');
        [$receiverManager, , $receiver] = $this->createStoreManagerWithStore('receiver@example.com', 'فرع حلب');
        $product = $this->createLegacyProduct($sender, 'مرآة موزاييك', amount: 0);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $sender->id, 'quantity' => 9]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $receiver->id, 'quantity' => 0]);
        $first = $this->plan($senderManager, $receiver, $product, 3);
        $second = $this->plan($senderManager, $receiver, $product, 2);
        $bell = fn (): array => array_map(
            fn (array $row): array => [$row['title'], Carbon::parse($row['timestamp'])->toDateTimeString(), $row['read']],
            array_values(array_filter(
                $this->signInPortal($receiverManager)->getJson('/api/store-manager/notifications')->assertOk()->json('data.notifications'),
                fn (array $row): bool => $row['type'] === 'transfer',
            )),
        );
        $titles = ['تحويل وارد '.$this->reference($first), 'تحويل وارد '.$this->reference($second)];

        $this->travelTo('2026-12-20 09:00:00');
        $this->step($senderManager, 'store-manager', $first, 'ship');
        $this->travelTo('2026-12-20 11:00:00');
        $this->step($senderManager, 'store-manager', $second, 'ship');
        $this->assertSame([[$titles[1], '2026-12-20 11:00:00', false], [$titles[0], '2026-12-20 09:00:00', false]], $bell());

        $this->travelTo('2026-12-22 15:30:00');
        $this->signInPortal($receiverManager)->postJson('/api/store-manager/notifications/read-all')->assertOk();
        $this->assertSame([[$titles[1], '2026-12-20 11:00:00', true], [$titles[0], '2026-12-20 09:00:00', true]], $bell());

        $this->step($receiverManager, 'store-manager', $first, 'receipt', 3);
        $this->assertSame([[$titles[0], '2026-12-22 15:30:00', false], [$titles[1], '2026-12-20 11:00:00', true]], $bell());
    }

    public function test_each_step_of_a_transfer_replaces_the_text_and_the_values_of_the_one_before(): void
    {
        [$senderManager, , $sender] = $this->createStoreManagerWithStore('sender@example.com', 'فرع باب توما');
        $sender->update(['name_en' => 'Bab Touma Branch']);
        [$receiverManager, , $receiver] = $this->createStoreManagerWithStore('receiver@example.com', 'فرع حلب');
        $admin = $this->createAdmin();
        $product = $this->createLegacyProduct($sender, 'مرآة موزاييك', amount: 0);
        $product->update(['name_en' => 'Mosaic Mirror']);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $sender->id, 'quantity' => 9]);
        StoreStockBalance::query()->create(['product_id' => $product->id, 'store_id' => $receiver->id, 'quantity' => 0]);

        $id = $this->plan($senderManager, $receiver, $product, 3);
        $reference = $this->reference($id);
        $code = $this->code($reference);
        $name = $this->isolated('مرآة موزاييك');
        $incoming = ['title' => 'تحويل وارد '.$reference, 'store_id' => $receiver->id];
        $shortage = ['title' => 'نقص في تحويل بضاعة '.$reference, 'store_id' => $sender->id];
        $followUp = ['title' => 'متابعة نقص تحويل بضاعة '.$reference, 'audience' => 'admin'];

        $this->step($senderManager, 'store-manager', $id, 'ship');
        $this->assertNotification("أُرسل إليك التحويل {$code}: 3 قطع من {$name}. افتح التحويل لتأكيد ما عُدّ فعلياً.",
            ['key' => 'transfer_shipped', 'title' => 'incoming', 'reference' => $reference, 'product' => 'Mosaic Mirror', 'quantity' => 3], $incoming);
        SystemNotification::query()->update(['is_read' => true]);

        $this->step($receiverManager, 'store-manager', $id, 'receipt', 1);
        $this->assertNotification("سُجل استلام قطعة واحدة من {$name} في التحويل {$code}. المتبقي قطعتان، وهو محجوز وقيد التحقق.",
            ['key' => 'transfer_received_short', 'title' => 'incoming', 'reference' => $reference, 'product' => 'Mosaic Mirror', 'received' => 1, 'remaining' => 2], $incoming);
        $short = ['reference' => $reference, 'product' => 'Mosaic Mirror', 'quantity' => 3, 'received' => 1, 'remaining' => 2];
        $text = "التحويل {$code}: المرسل 3 قطع من {$name}، والواصل قطعة واحدة، والمتبقي قطعتان قيد التحقق.";
        $this->assertNotification($text, ['key' => 'transfer_short', 'title' => 'shortage', ...$short], $shortage);
        $this->assertNotification($text, ['key' => 'transfer_short', 'title' => 'follow_up', ...$short], $followUp);

        $this->step($senderManager, 'store-manager', $id, 'report-found', 2);
        $this->assertNotification("أبلغت عن العثور على قطعتين من {$name} في التحويل {$code}. بانتظار اعتماد مدير المتاجر.",
            ['key' => 'transfer_found_reported', 'title' => 'shortage', 'reference' => $reference, 'product' => 'Mosaic Mirror', 'found' => 2], $shortage);
        $this->assertNotification('أبلغ المرسل في '.$this->isolated('فرع باب توما')." عن العثور على قطعتين من {$name} في التحويل {$code}. بانتظار اعتمادك لتعود إلى رصيده المتاح.",
            ['key' => 'transfer_found_to_approve', 'title' => 'follow_up', 'reference' => $reference, 'product' => 'Mosaic Mirror', 'found' => 2, 'sender' => 'Bab Touma Branch'], $followUp);

        $this->step($admin, 'admin', $id, 'resolve-found', 2);
        foreach (['incoming' => $incoming, 'shortage' => $shortage, 'follow_up' => $followUp] as $title => $row) {
            $this->assertNotification("أُغلقت متابعة التحويل {$code}. المرسل 3 قطع والواصل قطعة واحدة، وسُوّي المتبقي بحسب نتيجة التحقق.",
                ['key' => 'transfer_resolved', 'title' => $title, 'reference' => $reference, 'quantity' => 3, 'received' => 1], $row);
        }
        $this->assertSame(3, SystemNotification::query()->where('type', 'transfer')->count());
        // Each of them opens the transfer itself, on the page of its reader.
        $this->assertSame([
            "/store/?page=products&tab=transfers&transfer={$id}",
            "/store/?page=products&tab=transfers&transfer={$id}",
            "/admin/?page=stock-transfers&transfer={$id}",
        ], SystemNotification::query()->where('type', 'transfer')->orderByRaw("audience = 'admin'")->pluck('link')->all());

        $whole = $this->plan($senderManager, $receiver, $product, 2);
        $this->step($senderManager, 'store-manager', $whole, 'ship');
        $this->step($receiverManager, 'store-manager', $whole, 'receipt', 2);
        $this->assertNotification("اكتمل استلام {$name} في التحويل ".$this->code($this->reference($whole)).': الواصل قطعتان من أصل قطعتين.',
            ['key' => 'transfer_received', 'title' => 'incoming', 'reference' => $this->reference($whole), 'product' => 'Mosaic Mirror', 'received' => 2, 'quantity' => 2],
            ['title' => 'تحويل وارد '.$this->reference($whole)]);

        $cancelled = $this->plan($senderManager, $receiver, $product, 1);
        $this->step($senderManager, 'store-manager', $cancelled, 'cancel');
        $this->assertNotification('أُلغي التحويل '.$this->code($this->reference($cancelled))." قبل إرساله: قطعة واحدة من {$name}. لم تتحرك أي كمية.",
            ['key' => 'transfer_cancelled', 'title' => 'cancelled', 'reference' => $this->reference($cancelled), 'product' => 'Mosaic Mirror', 'quantity' => 1],
            ['title' => 'إلغاء التحويل '.$this->reference($cancelled)]);
    }

    public function test_treasury_notifications_keep_who_did_it_the_place_the_amounts_and_the_typed_reason(): void
    {
        $admin = $this->createAdmin();
        [$manager, , $branch] = $this->createStoreManagerWithStore(storeName: 'فرع باب توما');
        $branch->update(['name_en' => 'Bab Touma Branch']);
        TreasuryMovement::query()->create([
            'store_id' => $branch->id, 'movement_type' => 'opening_balance', 'source_type' => 'notification_test', 'source_id' => 1,
            'signed_amount' => '1300.00', 'recorded_by_user_id' => $manager->id, 'posted_at' => now(),
        ]);
        $site = $this->isolated('فرع باب توما');
        $actor = $this->isolated('Admin User');

        $countId = $this->treasury($admin, 'counts', ['store_id' => $branch->id, 'actual_amount' => '1287.50', 'expected_balance' => '1300.00'])->json('data.count.id');
        $this->assertNotification("سجّل العدّ رقم {$countId} فرقاً قدره −\$12.50 في {$site}.",
            ['key' => 'cash_count_variance', 'count' => $countId, 'amount' => '-12.50', 'site' => 'Bab Touma Branch']);

        $adjustment = $this->treasury($admin, 'variance-adjustments', ['count_id' => $countId, 'expected_balance' => '1300.00', 'reason' => 'نقص مؤكد'])->json('data.adjustment.reference');
        $this->assertNotification('سجّل '.$actor.' تسوية فرق الجرد '.$this->code($adjustment)." في {$site} بمبلغ −\$12.50. الرصيد الدفتري بعد التسوية \$1,287.50. السبب: ".$this->isolated('نقص مؤكد'),
            ['key' => 'variance_adjustment', 'actor' => 'Admin User', 'reference' => $adjustment, 'site' => 'Bab Touma Branch', 'amount' => '-12.50', 'balance' => '1287.50', 'reason' => 'نقص مؤكد']);

        $withdrawal = $this->treasury($admin, 'withdrawals', ['store_id' => $branch->id, 'mode' => 'full', 'expected_balance' => '1287.50', 'cash_count_id' => $countId, 'note' => 'تسليم نهاية اليوم'])->json('data.withdrawal.reference');
        $this->assertNotification("سجّل {$actor} سحب \$1,287.50 من {$site} إلى خزينة الإدارة. الرصيد الدفتري المتبقي \$0. المرجع ".$this->code($withdrawal).'. '.$this->isolated('تسليم نهاية اليوم'),
            ['key' => 'treasury_withdrawal', 'actor' => 'Admin User', 'reference' => $withdrawal, 'site' => 'Bab Touma Branch', 'amount' => '1287.50', 'balance' => '0.00', 'note' => 'تسليم نهاية اليوم']);

        $funding = $this->treasury($admin, 'funding', ['store_id' => $branch->id, 'amount' => '65.00', 'management_expected_balance' => '1287.50', 'store_expected_balance' => '0.00'])->json('data.funding.reference');
        $this->assertNotification("سجّل {$actor} تغذية بمبلغ \$65 من خزينة الإدارة إلى {$site}. الرصيد الدفتري بعد التغذية \$65. المرجع ".$this->code($funding).'.',
            ['key' => 'treasury_funding', 'actor' => 'Admin User', 'reference' => $funding, 'site' => 'Bab Touma Branch', 'amount' => '65.00', 'balance' => '65.00', 'note' => null]);

        $fundingLeg = TreasuryMovement::query()->where('source_type', 'site_cash_funding')->where('store_id', $branch->id)->sole();
        $reversal = $this->treasury($admin, 'reversals', ['movement_id' => $fundingLeg->id, 'store_expected_balance' => '65.00', 'management_expected_balance' => '1222.50', 'reason' => 'Entered twice'])->json('data.reversal.reference');
        $this->assertNotification("سجّل {$actor} القيد العكسي ".$this->code($reversal).' للحركة '.$this->code($funding)." في {$site} بمبلغ −\$65. الرصيد الدفتري بعد العكس \$0. السبب: ".$this->isolated('Entered twice'),
            ['key' => 'treasury_reversal', 'actor' => 'Admin User', 'reference' => $reversal, 'site' => 'Bab Touma Branch', 'amount' => '-65.00', 'balance' => '0.00', 'original_reference' => $funding, 'reason' => 'Entered twice']);
    }

    public function test_a_repeat_within_a_day_is_still_dropped_when_its_values_changed(): void
    {
        [, , $branch] = $this->createStoreManagerWithStore();
        $product = $this->createProduct($branch, 'Copper Tray', amount: 4);

        app(NotificationService::class)->notifyLowStock($product);
        StoreStockBalance::query()->update(['quantity' => 3]);
        app(NotificationService::class)->notifyLowStock($product);
        $this->assertSame(['admin' => 1, 'store-manager' => 1], SystemNotification::query()->get()->countBy('audience')->sortKeys()->all());

        $this->travel(25)->hours();
        app(NotificationService::class)->notifyLowStock($product);
        $this->assertSame(['admin' => 2, 'store-manager' => 2], SystemNotification::query()->get()->countBy('audience')->sortKeys()->all());
    }

    public function test_a_notification_that_forgets_or_adds_a_value_is_refused(): void
    {
        $kind = StaffNotificationKind::LowStock;
        $this->assertSame(['key' => 'low_stock', 'quantity' => 2, 'product' => null], $kind->translation(['quantity' => 2, 'product' => null]));

        foreach ([['product' => 'Copper Tray'], ['product' => 'Copper Tray', 'quantity' => 2, 'branch' => 'Main']] as $values) {
            try {
                $kind->translation($values);
                $this->fail('The kind took '.implode(', ', array_keys($values)).'.');
            } catch (\LogicException $exception) {
                $this->assertStringContainsString('product, quantity', $exception->getMessage());
            }
        }
    }

    /** A row written anywhere else would have no English sentence. */
    public function test_only_the_model_writes_a_staff_notification(): void
    {
        $writers = collect(File::allFiles(app_path()))
            ->filter(fn ($file): bool => preg_match('/SystemNotification::(query\(\)->)?(create|insert|updateOrCreate|firstOrCreate|upsert|forceCreate)\b|new SystemNotification\b|[\'"]system_notifications[\'"]/', $file->getContents()) === 1)
            ->map(fn ($file): string => $file->getRelativePathname())
            ->values()->all();

        $this->assertSame([], $writers);
    }

    /** @param  array<string, mixed>  $translation */
    private function assertNotification(string $description, array $translation, array $where = []): void
    {
        $row = SystemNotification::query()->where('description', $description)->where($where)->first();

        $this->assertNotNull($row, "No notification says: {$description}\nThere are:\n".SystemNotification::query()->pluck('description')->implode("\n"));
        $this->assertSame($translation, $row->translation);
        $this->assertFalse($row->is_read);
    }

    /** A name or free text as the plain text isolates it (ADR 0039); code() is the one for order numbers and references. */
    private function isolated(string $text): string
    {
        return "\u{2068}{$text}\u{2069}";
    }

    private function code(string $text): string
    {
        return "\u{2066}{$text}\u{2069}";
    }

    private function order(Customer $customer): Cart
    {
        return Cart::query()->create([
            'customer_id' => $customer->id,
            'status' => 'new',
            'order_number' => 'DA-2043',
            'payment_method' => 'cash_on_delivery',
            'placed_at' => now(),
            'total_price_before_coupon' => 1300,
            'total_price_after_coupon' => 1234.5,
        ]);
    }

    private function task(Cart $order, Store $branch): OrderItemAllocation
    {
        $product = $this->createProduct($branch, 'Copper Tray '.Str::random(4));
        $line = ProductCart::query()->create([
            'cart_id' => $order->id, 'product_id' => $product->id, 'count' => 1, 'sum_price' => 120, 'product_snapshot' => ['name' => $product->name],
        ]);

        return OrderItemAllocation::query()->create([
            'product_cart_id' => $line->id, 'store_id' => $branch->id, 'quantity' => 1, 'stock_type' => 'location', 'fulfillment_status' => 'reserved',
        ]);
    }

    private function contact(Customer $customer, string $subject): ContactUs
    {
        return ContactUs::query()->create(['customer_id' => $customer->id, 'subject' => $subject, 'message' => 'متى يصل طلبي؟', 'type' => 'inquiry', 'status' => 'new']);
    }

    private function plan(User $manager, Store $to, Product $product, int $quantity): int
    {
        return $this->signInPortal($manager)->postJson('/api/store-manager/transfers', [
            'to_store_id' => $to->id, 'product_id' => $product->id, 'quantity' => $quantity,
        ])->assertCreated()->json('data.transfer.id');
    }

    private function step(User $user, string $portal, int $transferId, string $action, ?int $quantity = null): void
    {
        $this->signInPortal($user)->postJson("/api/{$portal}/transfers/{$transferId}/{$action}", array_filter([
            'quantity' => $quantity, 'idempotency_key' => (string) Str::uuid(),
        ]))->assertOk();
    }

    private function reference(int $transferId): string
    {
        return 'TR-'.str_pad((string) $transferId, 4, '0', STR_PAD_LEFT);
    }

    private function treasury(User $admin, string $operation, array $payload)
    {
        return $this->signInPortal($admin)->postJson('/api/admin/treasury/'.$operation, [
            ...$payload, 'idempotency_key' => (string) Str::uuid(),
        ])->assertCreated();
    }
}
