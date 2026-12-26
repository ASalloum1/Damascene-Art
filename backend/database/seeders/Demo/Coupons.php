<?php

namespace Database\Seeders\Demo;

use App\Services\backoffice\BackofficeService;

/** The discount codes of the demo shop. */
final readonly class Coupons
{
    public const BRANCH = 'SHAM10';

    public const ONLINE = 'WELCOME10';

    /** Only the main customer can use it. */
    private const PERSONAL = 'LAYAN15';

    public function __construct(private ShopFloor $floor, private Customers $customers) {}

    public function plan(): void
    {
        $this->floor->onDay(30, 0.5, fn () => $this->create(['audience' => 'vip', 'customer_ids' => [$this->customers->get(Customers::MAIN)->id], 'code' => self::PERSONAL, 'name' => 'هدية لعميلة دائمة 15%', 'type' => 'percentage', 'value' => 15, 'is_active' => true]));
    }

    public function open(): void
    {
        foreach ([
            [self::BRANCH, 'خصم الزوار 10%', 'percentage', 10, true],
            [self::ONLINE, 'خصم الطلب الأول 10%', 'percentage', 10, true],
            ['GIFT15', 'حسم 15 دولاراً على الهدايا', 'fixed', 15, true],
            ['SUMMER20', 'خصم الصيف 20%', 'percentage', 20, false],
        ] as [$code, $name, $type, $value, $isActive]) {
            $this->create(['audience' => 'public', 'code' => $code, 'name' => $name, 'type' => $type, 'value' => $value, 'is_active' => $isActive]);
        }
    }

    /** @param array<string, mixed> $coupon */
    private function create(array $coupon): void
    {
        app(BackofficeService::class)->createCoupon($this->floor->admin()->admin, $coupon, $this->floor->admin());
    }
}
