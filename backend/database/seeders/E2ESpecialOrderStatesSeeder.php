<?php

namespace Database\Seeders;

use App\Models\Customer;
use App\Models\Product;
use App\Models\SpecialOrder;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

/**
 * #261: one customer whose custom orders stand at each stage the customer can see in
 * «طلباتي» (tests/my-requests.e2e.ts), plus one open wholesale request (#259). The decision columns are the ones #258's schema
 * defines and #260's admin actions write: `status`, `agreed_price`, `decided_at`,
 * `decided_by`, `decision_reason`. Their own customer, so no other test sees the rows.
 * This seeder is invoked only by the customer E2E stack.
 */
class E2ESpecialOrderStatesSeeder extends Seeder
{
    public const EMAIL = 'special-requests@example.com';

    public const PHOTO_PATH = 'special-orders/e2e-accepted-reference.png';

    public const WHOLESALE_ORGANIZATION = 'فندق الياسمين';

    public function run(): void
    {
        $adminId = User::query()->where('type', 'admin')->value('id');
        $customer = $this->customer();
        $mirror = Product::query()->where('name', 'Mosaic Mirror')->firstOrFail();

        $bytes = file_get_contents(dirname(base_path()).'/frontend/customer-guest/tests/fixtures/reference.png');
        if (! is_string($bytes) || $bytes === '') {
            throw new RuntimeException('The special order E2E photo fixture is missing.');
        }
        Storage::disk('public')->put(self::PHOTO_PATH, $bytes);

        // Oldest first, so the newest (the accepted one) heads the list.
        // A wholesale request (#259) shows its organization in the row.
        $this->request($customer, 5, [
            'type' => SpecialOrder::TYPE_WHOLESALE,
            'status' => 'new',
            'pudget' => 1200,
            'budget_basis' => 'total',
            'organization_name' => self::WHOLESALE_ORGANIZATION,
            'organization_type' => 'hotel',
            'contact_phone' => '0999777774',
            'delivery_city' => 'دمشق',
            'customizations' => ['logo'],
        ], [['product' => $mirror, 'quantity' => 20, 'description' => 'لغرف الطابق الأول']]);

        $this->request($customer, 4, [
            'status' => 'awaiting_quote',
        ], [['product' => null, 'quantity' => 1, 'description' => 'طاولة قهوة مطعّمة بالصدف، 80×50 سم']]);

        $this->request($customer, 3, [
            'status' => 'closed',
            'decided_at' => now()->subDays(2),
            'decided_by' => $adminId,
            'decision_reason' => 'كان الزبون يستفسر فقط، ولم يطلب المتابعة.',
        ], [['product' => null, 'quantity' => 1, 'description' => 'صندوق خشبي محفور للهدايا']]);

        $this->request($customer, 2, [
            'status' => 'rejected',
            'decided_at' => now()->subDay(),
            'decided_by' => $adminId,
            'decision_reason' => 'التصميم المطلوب خارج ما تصنعه الورشة.',
        ], [['product' => null, 'quantity' => 2, 'description' => 'ثريا نحاسية بقطر مترين']]);

        $this->request($customer, 1, [
            'status' => 'processing',
            'pudget' => 400,
            'agreed_price' => 380,
            'photo' => self::PHOTO_PATH,
            'decided_at' => now()->subHours(3),
            'decided_by' => $adminId,
        ], [
            ['product' => $mirror, 'quantity' => 2, 'description' => 'بإطار أعرض وألوان أهدأ'],
            ['product' => null, 'quantity' => 1, 'description' => 'علبة مجوهرات خشبية مطعّمة بالصدف'],
        ]);
    }

    private function customer(): Customer
    {
        $user = User::query()->updateOrCreate(['email' => self::EMAIL], [
            'first_name' => 'Lina',
            'last_name' => 'Haddad',
            'phone' => '0999777773',
            'password' => 'password123',
            'address' => 'Damascus',
            'type' => 'customers',
            'status' => 'active',
        ]);

        return Customer::query()->firstOrCreate(['user_id' => $user->id]);
    }

    /**
     * @param  array<string, mixed>  $attributes
     * @param  list<array{product: Product|null, quantity: int, description: string}>  $lines
     */
    private function request(Customer $customer, int $daysAgo, array $attributes, array $lines): void
    {
        $order = SpecialOrder::query()->create([
            'customer_id' => $customer->id,
            'type' => SpecialOrder::TYPE_CUSTOM,
            'pudget' => 250,
            'is_read' => true,
            ...$attributes,
        ]);
        $sentAt = now()->subDays($daysAgo);
        $order->forceFill(['created_at' => $sentAt, 'updated_at' => $sentAt])->save();

        foreach ($lines as $index => $line) {
            $order->lines()->create([
                'position' => $index + 1,
                'product_id' => $line['product']?->id,
                'product_name' => $line['product']?->name,
                'quantity' => $line['quantity'],
                'description' => $line['description'],
            ]);
        }
    }
}
