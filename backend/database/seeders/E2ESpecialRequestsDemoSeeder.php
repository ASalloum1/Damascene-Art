<?php

namespace Database\Seeders;

use App\Models\Conversation;
use App\Models\ConversationMessage;
use App\Models\ConversationParticipant;
use App\Models\Customer;
use App\Models\Product;
use App\Models\SpecialOrder;
use App\Models\User;
use App\Services\admins\SpecialRequestQuoteService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;

/**
 * PROTOTYPE ONLY (#245, round 4): custom and wholesale requests in every state, so the owner
 * sees a full board and log on a fresh stack. The store-manager E2E stack runs it only when
 * `E2E_SPECIAL_REQUESTS_DEMO=true`; no test depends on it. The port to the integration branch
 * drops it. Rows are written directly (no notifications, no broadcasts); a conversation
 * about a request holds the messages its state implies, with the admin's read cursor set so
 * an unanswered customer reply counts as unread.
 */
class E2ESpecialRequestsDemoSeeder extends Seeder
{
    private User $admin;

    private CarbonImmutable $now;

    public function run(): void
    {
        $this->admin = User::query()->where('type', 'admin')->orderBy('id')->firstOrFail();
        $this->now = CarbonImmutable::now();
        $mirror = Product::query()->where('name', 'Mosaic Mirror')->first();
        $tray = Product::query()->where('name', 'Copper Tray')->first();
        $lantern = Product::query()->where('name', 'Damascus Lantern')->first();
        $lina = $this->customer('demo-lina@example.com', 'لينا', 'حداد', '0999111001');
        $omar = $this->customer('demo-omar@example.com', 'عمر', 'الشامي', '0999111002');
        $rana = $this->customer('demo-rana@example.com', 'رنا', 'العلي', '0999111003');

        // «بانتظارنا»
        $this->request($lina, hours: 2, unread: true, lines: [[null, 1, 'طاولة قهوة مطعّمة بالصدف، 80×50 سم']], attributes: ['pudget' => 500]);
        $this->request($omar, hours: 5, unread: true, type: SpecialOrder::TYPE_WHOLESALE, lines: [[$mirror, 24, 'للغرف الجديدة في الطابق الثاني']], attributes: [
            'pudget' => 2600, 'budget_basis' => 'total', 'organization_name' => 'فندق الياسمين', 'organization_type' => 'hotel',
            'contact_phone' => '0999222001', 'delivery_city' => 'دمشق', 'delivery_date' => $this->now->addDays(18)->toDateString(),
            'customizations' => ['logo', 'other'], 'notes' => 'نريد شعار الفندق محفوراً في أسفل الإطار، بلون نحاسي هادئ.',
        ]);
        $this->request($rana, hours: 26, status: 'in_progress', lines: [[$tray, 2, 'بنقش اسمَي العروسين في الوسط']], attributes: ['pudget' => 180]);
        $replied = $this->request($lina, hours: 50, status: 'replied', lines: [[null, 1, 'صندوق مجوهرات خشبي بثلاثة أدراج']], attributes: ['pudget' => 220]);
        $this->conversation($replied, [['admin', 'أهلاً لينا، هل تفضّلين خشب الجوز أم المشمش؟', 49]]);
        $quoting = $this->request($omar, hours: 70, status: 'awaiting_quote', lines: [[$lantern, 3, 'بزجاج ملوّن أزرق']], attributes: ['pudget' => 300]);
        $this->conversation($quoting, [
            ['admin', 'هل تريد الفوانيس بالحجم نفسه؟', 69],
            ['customer', 'نعم بالحجم نفسه، وبزجاج أزرق لو سمحتم.', 60],
        ]);

        // «بانتظار الزبون»
        $quotedHotel = $this->request($rana, hours: 120, status: 'awaiting_customer', type: SpecialOrder::TYPE_WHOLESALE, lines: [[$tray, 40, 'هدايا لموظفي الشركة']], attributes: [
            'pudget' => 45, 'budget_basis' => 'unit', 'organization_name' => 'شركة النور للتجارة', 'organization_type' => 'company',
            'contact_phone' => '0999222002', 'delivery_city' => 'حلب', 'delivery_date' => $this->now->addDays(30)->toDateString(),
            'customizations' => ['gift_wrap'],
        ]);
        $this->quote($quotedHotel, 1720, 30);
        $quotedCustom = $this->request($lina, hours: 96, status: 'awaiting_customer', lines: [[$mirror, 1, 'بإطار أعرض وألوان أهدأ']], attributes: ['pudget' => 300]);
        $this->quote($quotedCustom, 320, 20, reply: 'السعر مناسب تقريباً، هل يمكن 300 $؟');

        // «قيد التنفيذ»
        $this->accepted($this->request($omar, hours: 200, lines: [[null, 2, 'كرسيان من الموزاييك للشرفة']], attributes: ['pudget' => 700]), 'processing', 650, 40);
        $this->accepted($this->request($rana, hours: 260, type: SpecialOrder::TYPE_WHOLESALE, lines: [[$lantern, 12, 'لقاعة المطعم']], attributes: [
            'pudget' => 1000, 'budget_basis' => 'total', 'organization_name' => 'مطعم بيت جدّي', 'organization_type' => 'restaurant',
            'contact_phone' => '0999222003', 'delivery_city' => 'دمشق', 'delivery_date' => $this->now->addDays(6)->toDateString(),
        ]), 'shipped', 940, 100);

        // The log: delivered, rejected, closed, cancelled.
        $delivered = $this->accepted($this->request($lina, hours: 400, lines: [[$tray, 1, 'بنقش آية الكرسي']], attributes: ['pudget' => 120]), 'completed', 110, 300);
        $delivered->forceFill(['collected_amount' => 110, 'collected_at' => $this->now->subHours(30), 'collected_by' => $this->admin->id])->save();
        $this->request($omar, hours: 330, status: 'rejected', lines: [[null, 1, 'ثريا نحاسية بقطر مترين']], attributes: [
            'decided_at' => $this->now->subHours(300), 'decided_by' => $this->admin->id, 'decision_reason' => 'المقاس المطلوب أكبر مما تصنعه الورشة.',
        ]);
        $this->request($rana, hours: 300, status: 'closed', lines: [[null, 1, 'لوحة خط عربي بإطار مذهّب']], attributes: [
            'decided_at' => $this->now->subHours(250), 'decided_by' => $this->admin->id, 'decision_reason' => 'كانت تستفسر عن الأسعار فقط.',
        ]);
        $cancelled = $this->accepted($this->request($lina, hours: 280, lines: [[$mirror, 2, 'مرآتان متطابقتان للمدخل']], attributes: ['pudget' => 200]), 'cancelled', 190, 240);
        $cancelled->forceFill(['cancelled_at' => $this->now->subHours(150), 'cancelled_by' => $this->admin->id, 'cancellation_reason' => 'سافرت الزبونة وطلبت الإلغاء.'])->save();
    }

    private function customer(string $email, string $first, string $last, string $phone): Customer
    {
        $user = User::query()->updateOrCreate(['email' => $email], [
            'first_name' => $first, 'last_name' => $last, 'phone' => $phone, 'password' => 'password123',
            'address' => 'Damascus', 'type' => 'customers', 'status' => 'active',
        ]);

        return Customer::query()->firstOrCreate(['user_id' => $user->id]);
    }

    /**
     * @param  list<array{0: Product|null, 1: int, 2: string}>  $lines
     * @param  array<string, mixed>  $attributes
     */
    private function request(
        Customer $customer,
        int $hours,
        array $lines,
        array $attributes = [],
        string $status = 'new',
        string $type = SpecialOrder::TYPE_CUSTOM,
        bool $unread = false,
    ): SpecialOrder {
        $order = SpecialOrder::query()->create([
            'customer_id' => $customer->id, 'type' => $type, 'status' => $status, 'is_read' => ! $unread, ...$attributes,
        ]);
        $sentAt = $this->now->subHours($hours);
        $order->forceFill(['created_at' => $sentAt, 'updated_at' => $sentAt])->save();
        foreach ($lines as $index => [$product, $quantity, $description]) {
            $order->lines()->create([
                'position' => $index + 1, 'product_id' => $product?->id, 'product_name' => $product?->name,
                'quantity' => $quantity, 'description' => $description,
            ]);
        }

        return $order;
    }

    /** The price sent in the request's conversation, as «أرسل السعر للزبون» would. */
    private function quote(SpecialOrder $order, float $price, int $hoursAgo, ?string $reply = null): void
    {
        $messages = [['admin', SpecialRequestQuoteService::defaultMessage($order, $price), $hoursAgo]];
        if ($reply !== null) {
            $messages[] = ['customer', $reply, max(1, $hoursAgo - 4)];
        }
        $this->conversation($order, $messages);
        $order->forceFill(['quoted_price' => $price, 'quoted_at' => $this->now->subHours($hoursAgo), 'quoted_by' => $this->admin->id])->save();
    }

    private function accepted(SpecialOrder $order, string $status, float $price, int $hoursAgo): SpecialOrder
    {
        $this->quote($order, $price, $hoursAgo + 20);
        $order->forceFill([
            'status' => $status, 'agreed_price' => $price, 'decided_at' => $this->now->subHours($hoursAgo), 'decided_by' => $this->admin->id,
        ])->save();

        return $order;
    }

    /**
     * @param  list<array{0: 'admin'|'customer', 1: string, 2: int}>  $messages  sender, body, hours ago (oldest first)
     */
    private function conversation(SpecialOrder $order, array $messages): void
    {
        $customerUserId = $order->customer()->value('user_id');
        $conversation = Conversation::query()->create([
            'kind' => 'customer_support', 'status' => 'open', 'created_by_user_id' => $this->admin->id,
            'customer_user_id' => $customerUserId,
            'subject' => ($order->type === SpecialOrder::TYPE_WHOLESALE ? 'طلب جملة' : 'طلب مخصص').' #'.$order->id,
            'claimed_by_user_id' => $this->admin->id, 'claimed_at' => $this->now->subHours($messages[0][2]),
            'linked_type' => 'special_order', 'linked_id' => $order->id,
        ]);
        $lastAdminMessage = null;
        $last = null;
        foreach ($messages as [$sender, $body, $hoursAgo]) {
            $message = ConversationMessage::query()->create([
                'conversation_id' => $conversation->id,
                'sender_user_id' => $sender === 'admin' ? $this->admin->id : $customerUserId,
                'body' => $body,
            ]);
            $at = $this->now->subHours($hoursAgo);
            $message->forceFill(['created_at' => $at])->save();
            $last = $at;
            if ($sender === 'admin') {
                $lastAdminMessage = $message->id;
            }
        }
        $conversation->forceFill(['last_message_at' => $last])->save();
        ConversationParticipant::query()->create([
            'conversation_id' => $conversation->id, 'user_id' => $this->admin->id,
            'role_snapshot' => 'admin', 'last_read_message_id' => $lastAdminMessage,
        ]);
    }
}
