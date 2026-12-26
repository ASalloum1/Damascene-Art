<?php

namespace Database\Seeders\Demo;

use App\Services\backoffice\BackofficeService;

/** The discount codes of the demo shop. */
final readonly class Coupons
{
    public const BRANCH = 'SHAM10';

    public const ONLINE = 'WELCOME10';

    public function __construct(private ShopFloor $floor) {}

    public function open(): void
    {
        foreach ([
            [self::BRANCH, 'خصم الزوار 10%', 'percentage', 10, true],
            [self::ONLINE, 'خصم الطلب الأول 10%', 'percentage', 10, true],
            ['GIFT15', 'حسم 15 دولاراً على الهدايا', 'fixed', 15, true],
            ['SUMMER20', 'خصم الصيف 20%', 'percentage', 20, false],
        ] as [$code, $name, $type, $value, $isActive]) {
            app(BackofficeService::class)->createCoupon($this->floor->admin()->admin, [
                'audience' => 'public', 'code' => $code, 'name' => $name, 'type' => $type, 'value' => $value, 'is_active' => $isActive,
            ], $this->floor->admin());
        }
    }
}
