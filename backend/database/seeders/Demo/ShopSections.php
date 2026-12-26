<?php

namespace Database\Seeders\Demo;

use App\Support\BusinessDay;
use App\Support\SpecialOrderStatus;
use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * How much work each section of the application shows in the demo shop (#420): over the year, today, and what
 * still waits for somebody. A section that would open almost empty is a problem.
 */
final readonly class ShopSections
{
    /** @return list<string> the sections that hold less than a visitor must find */
    public function problems(): array
    {
        $problems = [];
        foreach ($this->counts() as $section => $count) {
            if ($count['year'] < $count['least']) {
                $problems[] = "{$section}: {$count['year']} over the year, and {$count['least']} or more are wanted.";
            }
            if ($count['everyDay'] && $count['today'] === 0) {
                $problems[] = "{$section}: nothing from today.";
            }
            if ($count['waiting'] === 0) {
                $problems[] = "{$section}: nothing waits for somebody.";
            }
        }

        return $problems;
    }

    /**
     * `least` is how many rows the year must have, and `everyDay` says whether today must have some. `waiting` is
     * null where nothing of this kind ever waits.
     *
     * @return array<string, array{year: int, least: int, today: int, everyDay: bool, waiting: ?int}>
     */
    public function counts(): array
    {
        $today = BusinessDay::containing(now())->startUtc();
        $counts = [];
        foreach ($this->sections() as $section => [$rows, $date, $least, $everyDay, $waiting]) {
            $counts[$section] = [
                'year' => (clone $rows)->count(), 'least' => $least,
                'today' => (clone $rows)->where($date, '>=', $today)->count(), 'everyDay' => $everyDay,
                'waiting' => $waiting === null ? null : (clone $rows)->where($waiting)->count(),
            ];
        }

        return $counts;
    }

    /** @return array<string, array{Builder, string, int, bool, ?Closure}> the rows, their date, the least of a year, whether today has some, and which of them wait */
    private function sections(): array
    {
        $is = fn (string ...$states): Closure => fn (Builder $rows) => $rows->whereIn('status', $states);
        $places = fn (string $kind): Builder => DB::table('stores')->where('kind', $kind)->select('id');
        $betweenBranches = fn (Builder $rows) => $rows->whereIn('from_store_id', $places('physical'))->whereIn('to_store_id', $places('physical'));

        return [
            'Sales in the branches' => [DB::table('in_store_sales'), 'confirmed_at', 700, true, null],
            'Returned sales of the branches' => [DB::table('in_store_sale_returns'), 'created_at', 24, true, $is('draft')],
            'Online orders' => [DB::table('carts')->whereNotNull('placed_at'), 'placed_at', 200, true, $is('new', 'processing', 'shipped')],
            'Parts of online orders the branches prepare' => [
                DB::table('order_item_allocations')->whereIn('store_id', $places('physical')), 'created_at', 60, true,
                fn (Builder $rows) => $rows->whereIn('fulfillment_status', ['reserved', 'shortage']),
            ],
            'Parcels refused at the door' => [DB::table('order_refusals'), 'refused_at', 8, false, fn (Builder $rows) => $rows->whereNull('received_at')],
            'Return requests from the website' => [DB::table('customer_return_requests'), 'submitted_at', 18, false, $is('open')],
            'Visits to return an online order' => [DB::table('customer_return_visits'), 'created_at', 20, false, $is('draft')],
            'Pieces a customer promised to bring' => [DB::table('customer_return_visit_items')->where('decision', 'promised'), 'created_at', 3, false, fn (Builder $rows) => $rows->whereNull('promise_resolution')],
            'Payments of the online store to the branches' => [
                DB::table('branch_settlements'), 'sent_at', 15, false, fn (Builder $rows) => $rows->whereNotIn('id', DB::table('branch_settlement_events')->select('branch_settlement_id')),
            ],
            'Restock requests' => [DB::table('product_requests')->where('type', 'restock'), 'created_at', 200, true, $is('pending', 'awaiting_purchase', 'partially_fulfilled')],
            'Pieces and products the branches asked to add' => [DB::table('product_requests')->where('type', 'addition')->where('decision', 'is not', 'direct_add'), 'created_at', 5, false, $is('pending')],
            'Changes of products the branches proposed' => [DB::table('product_requests')->where('type', 'modification'), 'created_at', 8, false, $is('pending')],
            'Pieces that came into the warehouse' => [DB::table('product_requests')->where('type', 'addition')->where('decision', 'direct_add'), 'created_at', 100, false, null],
            'Transfers from the warehouse' => [DB::table('stock_transfers')->whereIn('from_store_id', $places('warehouse')), 'created_at', 200, false, $is('awaiting_sender', 'in_transit', 'shortage')],
            'Transfers between the branches' => [DB::table('stock_transfers')->where($betweenBranches), 'created_at', 25, true, $is('awaiting_sender', 'in_transit', 'shortage')],
            'Damaged pieces' => [DB::table('damaged_inventory_units'), 'created_at', 40, true, $is('damaged')],
            'Invoices of the workshops' => [DB::table('vendor_invoices'), 'received_at', 60, true, $is('open', 'on_hold')],
            'Payments to the workshops' => [DB::table('vendor_invoice_payments'), 'paid_at', 80, true, null],
            'Expenses' => [DB::table('store_expenses'), 'paid_at', 150, true, null],
            'Corrected expenses' => [DB::table('store_expense_corrections'), 'corrected_at', 10, false, null],
            'Corrected invoices' => [
                DB::query()->fromSub(DB::table('vendor_invoice_payment_corrections')->select('created_at')
                    ->unionAll(DB::table('vendor_invoice_discount_corrections')->select('created_at'))->unionAll(DB::table('vendor_invoice_note_corrections')->select('created_at')), 'corrections'),
                'created_at', 10, false, null,
            ],
            'Cash counts' => [
                DB::table('treasury_cash_counts'), 'counted_at', 100, true,
                fn (Builder $rows) => $rows->where('variance_amount', '!=', 0)->whereNotIn('id', DB::table('treasury_variance_adjustments')->select('treasury_cash_count_id')),
            ],
            'Money from the branches to the management' => [DB::table('treasury_withdrawals'), 'posted_at', 80, false, null],
            'Money from the management to the branches' => [DB::table('treasury_fundings'), 'posted_at', 12, false, null],
            'Deposits of the management' => [DB::table('management_treasury_deposits'), 'posted_at', 12, false, null],
            'Spendings of the management' => [DB::table('management_treasury_spendings'), 'posted_at', 40, true, null],
            'Movements of money taken back' => [DB::table('treasury_movement_reversals'), 'posted_at', 4, false, null],
            'Custom orders' => [DB::table('special_orders')->where('type', 'custom'), 'created_at', 20, true, $is(...SpecialOrderStatus::OPEN)],
            'Wholesale requests' => [DB::table('special_orders')->where('type', 'wholesale'), 'created_at', 12, true, $is(...SpecialOrderStatus::OPEN)],
            'Messages of the customers' => [
                DB::table('conversation_messages')->whereIn('conversation_id', DB::table('conversations')->where('kind', 'customer_support')->select('id')), 'created_at', 150, true, $this->isUnanswered(...),
            ],
            'Messages inside the team' => [DB::table('conversation_messages')->whereIn('conversation_id', DB::table('conversations')->where('kind', 'direct_staff')->select('id')), 'created_at', 30, true, null],
            'Messages from the contact page' => [DB::table('contact_us'), 'created_at', 10, false, $is('new')],
            'Reviews of the products' => [DB::table('rate_feedback_products'), 'created_at', 90, true, $is('pending')],
            'Reviews of the store' => [DB::table('rate_feedbacks'), 'created_at', 18, true, $is('pending')],
            'Discount codes' => [DB::table('coupons'), 'created_at', 6, false, fn (Builder $rows) => $rows->where('is_active', true)],
            'Discount codes of one customer' => [DB::table('special_coupons'), 'created_at', 4, false, fn (Builder $rows) => $rows->where('is_active', true)],
            'Customers' => [DB::table('customers'), 'created_at', 100, true, null],
            'Wishes' => [DB::table('wish_lists'), 'created_at', 100, true, null],
            'Carts that were not ordered' => [DB::table('carts')->where('status', 'in-progres'), 'created_at', 8, true, null],
            'Notifications' => [DB::table('system_notifications'), 'created_at', 1000, true, null],
        ];
    }

    /** The last word of an open conversation is the customer's. */
    private function isUnanswered(Builder $messages): void
    {
        $messages->whereIn('id', DB::table('conversation_messages')->selectRaw('MAX(id)')->groupBy('conversation_id'))
            ->whereIn('conversation_id', DB::table('conversations')->where('status', 'open')->select('id'))
            ->whereIn('sender_user_id', DB::table('users')->where('type', 'customers')->select('id'));
    }
}
