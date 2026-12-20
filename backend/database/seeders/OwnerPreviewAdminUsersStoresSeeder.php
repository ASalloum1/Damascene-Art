<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductCart;
use App\Models\Shipping;
use App\Models\Store;
use App\Models\User;
use App\Services\backoffice\BackofficeService;
use App\Services\customers\ShippingQuoteService;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use Carbon\CarbonInterface;
use Illuminate\Database\Seeder;
use RuntimeException;

/**
 * Users and branches for the owner's comparison previews of «إدارة المستخدمين» and «إدارة المتاجر»
 * (#329). The Admin E2E stack runs it after its own seeders only when OWNER_PREVIEW_SEED=1
 * (frontend/Admin-panel/scripts/e2e-stack.js); nothing else calls it, so E2E runs are unchanged.
 *
 * Accounts and branches go through BackofficeService, the same calls the admin pages make, so each
 * row is in a state the app can reach: a branch whose manager was set to «بدون متجر» (#243), a
 * disabled branch, branchless and disabled store managers, a second admin and enough customers for
 * three pages of ten. Two things only real activity produces are written directly: `last_active_at`
 * and two completed orders at «فرع الصالحية» (one this business month, one last month), so its
 * card shows a monthly revenue that leaves the earlier month out. The seeded accounts and branches
 * are never changed. A second run refuses before it writes anything.
 */
class OwnerPreviewAdminUsersStoresSeeder extends Seeder
{
    private const PASSWORD = 'password123';

    private const MARKER_EMAIL = 'ahmad.shami@example.com';

    /** Customers: first name, last name, email, phone, status, minutes since last activity (null: never). */
    private const CUSTOMERS = [
        ['أحمد', 'الشامي', 'ahmad.shami@example.com', '0944200101', 'active', 3],
        ['Sarah', 'Collins', 'sarah.collins@example.com', '0944200102', 'active', 120],
        ['فاطمة', 'الزين', 'fatima.zein@example.com', '0944200103', 'active', 60 * 24],
        ['Daniel', 'Brooks', 'daniel.brooks@example.com', '0944200104', 'active', 60 * 24 * 21],
        ['محمد', 'العلي', 'mohammad.ali@example.com', '0944200105', 'active', 45],
        ['Emma', 'Wright', 'emma.wright@example.com', null, 'active', 60 * 5],
        ['ريم', 'السباعي', 'reem.sibai@example.com', '0944200107', 'disabled', 60 * 24 * 21],
        ['Lucas', 'Martin', 'lucas.martin@example.com', '0944200108', 'disabled', 60 * 24 * 3],
        ['هالة', 'الدروبي', 'hala.droubi@example.com', null, 'active', 60 * 24],
        ['Olivia', 'Bennett', 'olivia.bennett@example.com', '0944200110', 'active', null],
        ['يوسف', 'القباني', 'yousef.qabbani@example.com', '0944200111', 'disabled', null],
        ['Noah', 'Turner', 'noah.turner@example.com', null, 'active', 10],
        ['خالد', 'الأيوبي', 'khaled.ayoubi@example.com', '0944200113', 'active', 60 * 24 * 7],
        ['Grace', 'Lee', 'a.very.long.customer.email.address.for.preview@example.com', null, 'active', 60 * 2],
    ];

    public function __construct(private readonly BackofficeService $backoffice) {}

    public function run(ShippingQuoteService $shippingQuotes): void
    {
        if (User::query()->where('email', self::MARKER_EMAIL)->exists()) {
            throw new RuntimeException('OwnerPreviewAdminUsersStoresSeeder.run: the preview users already exist; start from a fresh database.');
        }

        // Customers first: the list is newest first, so page 1 shows the staff accounts too.
        foreach (self::CUSTOMERS as [$firstName, $lastName, $email, $phone, $status, $minutes]) {
            $customer = $this->create(['first_name' => $firstName, 'last_name' => $lastName, 'email' => $email, 'phone' => $phone, 'role' => 'customers'], $minutes);
            if ($status === 'disabled') {
                $this->backoffice->updateUserStatus($customer['id'], 'disabled');
            }
        }

        // A branch with a manager, filled the way the store form saves it.
        $salihiyeh = $this->branch(
            $this->staff('ليلى', 'الحلبي', 'leila.halabi@example.com', '0944100201', 3),
            ['name' => 'فرع الصالحية', 'description' => 'فرع قريب من سوق الصالحية.', 'phone' => '0112230001', 'address' => 'دمشق، شارع الصالحية'],
        );
        $this->branch(
            $this->staff('Karim', 'Haddad', 'karim.haddad@example.com', '0944100202', 60 * 6),
            [
                'name' => 'Hamidiyah Souk Branch',
                'description' => 'Handmade inlay and brocade near the Umayyad Mosque.',
                'email' => 'hamidiyah.branch@example.com',
                'phone' => '0112230002',
                'address' => 'Al-Hamidiyah Souk, Old Damascus',
            ],
        );
        // A long branch name, for the card's truncated title.
        $this->branch(
            $this->staff('سامر', 'الخطيب', 'samer.khatib@example.com', '0944100203', 60 * 24 * 2),
            ['name' => 'معرض دمشق للفنون اليدوية والموزاييك الشرقي في باب شرقي', 'phone' => '0112230003', 'address' => 'دمشق، باب شرقي'],
        );
        // A branch left without a manager: its manager was set to «بدون متجر» from the user form (#243).
        $sami = $this->staff('سامي', 'نصّار', 'sami.nassar@example.com', '0944100204', 60 * 24 * 10);
        $this->branch($sami, ['name' => 'فرع باب توما', 'phone' => '0112230004', 'address' => 'دمشق، باب توما']);
        $this->backoffice->updateUser($sami['id'], ['store_id' => null]);
        // A disabled branch that keeps its manager.
        $workshop = $this->branch(
            $this->staff('Rana', 'Mardini', 'rana.mardini@example.com', '0944100205', 60 * 24 * 30),
            ['name' => 'Old City Workshop', 'address' => 'Straight Street, Old Damascus'],
        );
        $this->backoffice->updateStoreStatus($workshop['id'], 'disabled');
        // A disabled store manager with no branch.
        $hadi = $this->staff('Hadi', 'Saleh', 'hadi.saleh@example.com', null, null);
        $this->backoffice->updateUserStatus($hadi['id'], 'disabled');

        $this->create(['first_name' => 'هبة', 'last_name' => 'العطار', 'email' => 'admin2@example.com', 'phone' => '0944100301', 'role' => 'admin'], 60);

        $store = Store::query()->findOrFail($salihiyeh['id']);
        $buyer = Customer::query()->whereHas('user', fn ($query) => $query->where('email', 'ahmad.shami@example.com'))->with('user')->firstOrFail();
        $this->completedOrder($store, $buyer, 'Copper Tray', 2, now(), $shippingQuotes);
        $lastMonth = BusinessDay::today()->start->startOfMonth()->subDay()->setTime(12, 0)->utc();
        $this->completedOrder($store, $buyer, 'Damascus Lantern', 1, $lastMonth, $shippingQuotes);
        if (env('BRANCH_MAP_PREVIEW') === '1') {
            $this->call(BranchMapPrototypeSeeder::class);
        }
    }

    /** @return array<string, mixed> */
    private function staff(string $firstName, string $lastName, string $email, ?string $phone, ?int $minutes): array
    {
        return $this->create(['first_name' => $firstName, 'last_name' => $lastName, 'email' => $email, 'phone' => $phone, 'role' => 'store-manager'], $minutes);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function create(array $data, ?int $minutesSinceActive): array
    {
        $user = $this->backoffice->createUser($data + ['password' => self::PASSWORD, 'status' => 'active']);
        if ($minutesSinceActive !== null) {
            User::query()->whereKey($user['id'])->update(['last_active_at' => now()->subMinutes($minutesSinceActive)]);
        }

        return $user;
    }

    /**
     * @param  array<string, mixed>  $manager  BackofficeService::createUser()
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function branch(array $manager, array $data): array
    {
        return $this->backoffice->createStore($data + ['manager_id' => $manager['store_manager_id'], 'status' => 'active']);
    }

    /** A completed order whose only line was sold by $store, priced like the checkout. */
    private function completedOrder(Store $store, Customer $customer, string $productName, int $count, CarbonInterface $placedAt, ShippingQuoteService $shippingQuotes): void
    {
        $product = Product::query()->where('name', $productName)->with('category')->firstOrFail();
        $unitPrice = round((float) ($product->new_price ?? $product->old_price ?? 0), 2);
        $total = round($unitPrice * $count, 2);

        $cart = new Cart;
        $cart->forceFill(['created_at' => $placedAt->copy()->subHour(), 'updated_at' => $placedAt]);
        $cart->fill([
            'customer_id' => $customer->id,
            'status' => 'completed',
            'payment_method' => 'cash_on_delivery',
            'secondary_phone' => $customer->user->phone,
            'placed_at' => $placedAt,
            'total_price_before_coupon' => $total,
            'total_price_after_coupon' => $total,
            'processing_at' => $placedAt->copy()->addHour(),
            'shipped_at' => $placedAt->copy()->addHours(2),
            'completed_at' => $placedAt->copy()->addHours(3),
        ]);
        $cart->timestamps = false;
        $cart->save();
        $cart->timestamps = true;
        $cart->forceFill(['order_number' => ApiPresenter::orderNumber($cart)])->save();

        // Staff read a line's branch from its snapshot only (ADR 0043).
        ProductCart::query()->create([
            'cart_id' => $cart->id,
            'product_id' => $product->id,
            'count' => $count,
            'sum_price' => $total,
            'product_snapshot' => [
                'id' => (int) $product->id,
                'product_id' => (int) $product->id,
                'code' => (string) ($product->getAttribute('code') ?? $product->id),
                'name' => $product->name,
                'image' => $product->image,
                'price' => $unitPrice,
                'old_price' => $product->old_price,
                'new_price' => $product->new_price,
                'category' => $product->category ? ['id' => $product->category->id, 'name' => $product->category->name] : null,
                'store' => ['id' => $store->id, 'name' => $store->name],
                'store_id' => $store->id,
                'category_id' => $product->category_id,
            ],
        ]);

        $address = ['country' => 'Syria', 'city' => 'Damascus', 'street' => 'Bab Touma Street', 'zip_code' => '10011'];
        Shipping::query()->create($address + [
            'cart_id' => $cart->id,
            'recipient_name' => trim($customer->user->first_name.' '.$customer->user->last_name),
            'recipient_phone' => $customer->user->phone,
            'shipping_type' => 'standard',
            'wrapping_type' => 'standard',
            'shipping_fee' => $shippingQuotes->fee('standard', $address['country'], $address['city']),
        ]);
    }
}
