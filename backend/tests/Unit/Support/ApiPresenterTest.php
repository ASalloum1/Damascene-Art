<?php

namespace Tests\Unit\Support;

use App\Http\Resources\Orders\OrderShippingResource;
use App\Models\Cart;
use App\Models\Shipping;
use App\Support\ApiPresenter;
use Carbon\CarbonImmutable;
use Tests\TestCase;

class ApiPresenterTest extends TestCase
{
    public function test_it_normalizes_common_portal_values_and_labels(): void
    {
        $this->assertSame('processing', ApiPresenter::normalizeOrderStatus('preparing'));
        $this->assertSame('قيد التجهيز', ApiPresenter::orderStatusLabel('preparing'));
        $this->assertSame('cash_on_delivery', ApiPresenter::normalizePaymentMethod('cod'));
        $this->assertSame('الدفع عند الاستلام', ApiPresenter::paymentMethodLabel('cod'));
        $this->assertSame('standard', ApiPresenter::normalizeShippingType('economy'));
        $this->assertSame('شحن عادي', ApiPresenter::shippingTypeLabel('economy'));
        $this->assertSame('gift', ApiPresenter::normalizeWrappingType('gift_wrap'));
        $this->assertSame('تغليف هدايا مزخرف', ApiPresenter::wrappingTypeLabel('gift_wrap'));
        $this->assertSame('disabled', ApiPresenter::normalizeUserStatus('inactive'));
        $this->assertSame('معطّل', ApiPresenter::userStatusLabel('inactive'));
    }

    public function test_it_builds_a_fallback_order_number_when_one_is_not_stored(): void
    {
        $cart = new Cart([
            'id' => 12,
            'status' => 'new',
            'placed_at' => CarbonImmutable::parse('2026-05-05 10:15:00'),
        ]);

        $cart->id = 12;
        $cart->placed_at = CarbonImmutable::parse('2026-05-05 10:15:00');

        $this->assertSame('ORD-20260505-0012', ApiPresenter::orderNumber($cart));
    }

    public function test_it_maps_shipping_and_tracking_steps_for_returned_orders(): void
    {
        $cart = new Cart([
            'id' => 8,
            'status' => 'returned',
        ]);

        $cart->id = 8;
        $cart->status = 'returned';
        $cart->placed_at = CarbonImmutable::parse('2026-05-05 09:00:00');
        $cart->updated_at = CarbonImmutable::parse('2026-05-06 14:00:00');

        $shipping = new Shipping([
            'recipient_name' => 'Rama Ali',
            'recipient_phone' => '0999555555',
            'country' => 'Syria',
            'street' => 'Bab Touma Street',
            'city' => 'Damascus',
            'zip_code' => '10011',
            'shipping_type' => 'economy',
            'wrapping_type' => 'gift_wrap',
        ]);

        $mappedShipping = OrderShippingResource::make($shipping)->resolve();
        $trackingSteps = ApiPresenter::trackingSteps($cart);

        $this->assertSame('standard', $mappedShipping['shipping_type']);
        $this->assertSame('شحن عادي', $mappedShipping['shipping_type_label']);
        $this->assertSame('gift', $mappedShipping['wrapping_type']);
        $this->assertSame('تغليف هدايا مزخرف', $mappedShipping['wrapping_type_label']);
        $this->assertCount(5, $trackingSteps);
        $this->assertSame('returned', $trackingSteps[4]['key']);
        $this->assertSame('current', $trackingSteps[4]['state']);
    }

    public function test_a_refused_order_has_its_own_status_and_ends_tracking_at_the_refusal(): void
    {
        foreach (['refused', 'refused_at_delivery', 'مرفوض عند الاستلام'] as $alias) {
            $this->assertSame('refused', ApiPresenter::normalizeOrderStatus($alias));
            $this->assertSame('مرفوض عند الاستلام', ApiPresenter::orderStatusLabel($alias));
        }
        $this->assertSame('refused_at', Cart::STAGE_DATE_COLUMNS['refused']);

        $cart = new Cart(['status' => 'refused']);
        $cart->placed_at = CarbonImmutable::parse('2026-12-10 09:00:00');
        $cart->processing_at = CarbonImmutable::parse('2026-12-11 09:00:00');
        $cart->shipped_at = CarbonImmutable::parse('2026-12-12 09:00:00');
        $cart->refused_at = CarbonImmutable::parse('2026-12-13 09:00:00');

        $steps = ApiPresenter::trackingSteps($cart);

        // The refusal replaces «تم التسليم»: the order never reached the customer.
        $this->assertSame(['new', 'processing', 'shipped', 'refused'], array_column($steps, 'key'));
        $this->assertSame(['completed', 'completed', 'completed', 'current'], array_column($steps, 'state'));
        $this->assertSame('رُفض عند الاستلام', $steps[3]['label']);
        $this->assertSame('2026-12-13 09:00:00', $steps[3]['date']->format('Y-m-d H:i:s'));
    }
}
