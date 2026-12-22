<?php

namespace Tests\Feature\Email;

use App\Models\Cart;
use App\Services\customers\CustomerPortalService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Symfony\Component\Mime\Email;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Concerns\PlacesOnlineOrders;
use Tests\TestCase;

/** A customer asks for the invoice of their own order again from «طلباتي» (#382). */
class InvoiceResendTest extends TestCase
{
    use CreatesPortalFixtures;
    use PlacesOnlineOrders;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
    }

    public function test_the_same_invoice_goes_to_the_address_the_account_has_now(): void
    {
        $order = $this->placeOrder(language: 'en');
        $order->productCarts->first()->product->update(['name' => 'Renamed', 'name_en' => 'Renamed', 'new_price' => 5]);

        // A new address is not the account's own before its link is opened (ADR 0055).
        $this->putJson('/api/customers/profile', ['email' => 'new-address@example.com'])->assertOk();
        $this->resend($order)->assertStatus(202)->assertJsonPath('data.email', 'customer@example.com');
        [$first, $change, $again] = $this->emails();
        $this->assertSame('customer@example.com', $again->getTo()[0]->getAddress());

        preg_match('/confirm-email#([^"]+)"/', $change->getHtmlBody(), $link);
        $this->postJson('/api/customers/email-confirmation', ['token' => $link[1]])->assertOk();
        $this->resend($order, ['Accept-Language' => 'ar'])
            ->assertStatus(202)->assertJsonPath('data.email', 'new-address@example.com');

        $latest = $this->emails()->last();
        $this->assertSame('new-address@example.com', $latest->getTo()[0]->getAddress());
        $this->assertSame($first->getSubject(), $latest->getSubject());
        $this->assertStringContainsString('Pearl box', $latest->getHtmlBody());
        $this->assertSame($this->textOf($first), $this->textOf($latest));
    }

    public function test_only_the_customer_of_the_order_can_ask(): void
    {
        $order = $this->placeOrder();
        [$other] = $this->createCustomer('other@example.com');
        Mail::fake();

        $this->signInPortal($other);
        $this->resend($order)->assertNotFound()->assertExactJson(['message' => 'Order not found for your account.']);
        $this->postJson('/api/customers/orders/999999/invoice')->assertNotFound()->assertExactJson(['message' => 'Order not found for your account.']);

        $this->signInPortal($this->createAdmin());
        $this->resend($order)->assertUnauthorized();

        Mail::assertNothingOutgoing();
    }

    public function test_a_cancelled_order_is_refused_and_a_finished_one_is_not(): void
    {
        $order = $this->placeOrder();
        Mail::fake();

        $order->update(['status' => 'cancelled']);
        $this->resend($order)->assertConflict()->assertJsonPath('code', 'order_cancelled');
        Mail::assertNothingOutgoing();

        $statuses = ['completed', 'refused', 'returned'];
        config(['mail.invoice_resends_per_day' => count($statuses)]);
        foreach ($statuses as $status) {
            $order->update(['status' => $status]);
            $this->resend($order)->assertStatus(202);
        }
        Mail::assertOutgoingCount(3);
    }

    public function test_the_daily_limit_counts_each_order_by_the_damascus_calendar(): void
    {
        config(['mail.invoice_resends_per_day' => 2]);
        $this->travelTo('2026-12-22 20:30:00'); // 23:30 in Damascus
        $order = $this->placeOrder();
        $user = $order->customer->user;
        $changed = $order->updated_at;
        Mail::fake();
        $this->travel(5)->minutes();

        $this->resend($order)->assertStatus(202);
        $this->resend($order)->assertStatus(202);
        $this->resend($order)->assertTooManyRequests()->assertJsonPath('code', 'invoice_resend_limit');
        Mail::assertOutgoingCount(2);

        $another = $order->replicate(['order_number'])->fill(['order_number' => 'DA-ANOTHER']);
        $another->save();
        $this->resend($another)->assertStatus(202);

        $this->travelTo('2026-12-22 21:05:00'); // 00:05 the next day in Damascus
        $this->signInPortal($user);
        $this->resend($order)->assertStatus(202);
        Mail::assertOutgoingCount(4);
        // The time of the order's last change dates older deliveries, for the return window.
        $this->assertEquals($changed, $order->fresh()->updated_at);
    }

    public function test_two_clicks_at_once_cannot_pass_the_limit(): void
    {
        config(['mail.invoice_resends_per_day' => 2]);
        $order = $this->placeOrder();
        $customer = $order->customer;
        Mail::fake();
        $this->resend($order)->assertStatus(202);
        // The other click takes the last one just after this one has read the order.
        $clicked = false;
        Event::listen('eloquent.retrieved: '.Cart::class, function () use ($customer, $order, &$clicked): void {
            if (! $clicked) {
                $clicked = true;
                app(CustomerPortalService::class)->resendInvoice($customer, $order->id);
            }
        });

        $this->resend($order)->assertTooManyRequests();

        $this->assertTrue($clicked);
        Mail::assertOutgoingCount(2);
    }

    public function test_a_refused_request_takes_nothing_from_the_limit(): void
    {
        config(['mail.invoice_resends_per_day' => 1]);
        $order = $this->placeOrder();
        Mail::fake();
        $order->update(['status' => 'cancelled']);
        $this->resend($order)->assertConflict();
        $this->resend($order)->assertConflict();
        $order->update(['status' => 'new']);

        $this->resend($order)->assertStatus(202);
    }

    private function resend(Cart $order, array $headers = []): TestResponse
    {
        return $this->postJson("/api/customers/orders/{$order->id}/invoice", [], $headers);
    }

    /** The email without the reference its picture gets anew in each message. */
    private function textOf(Email $email): string
    {
        return preg_replace('/cid:[^"]+/', 'cid', $email->getHtmlBody());
    }

    /** @return Collection<int, Email> */
    private function emails(): Collection
    {
        return Mail::mailer()->getSymfonyTransport()->messages()->map(fn ($message) => $message->getOriginalMessage());
    }
}
