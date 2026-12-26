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

    /** @return array<string, array{year: int, least: int, today: int, everyDay: bool, waiting: ?int}> */
    public function counts(): array
    {
        $today = BusinessDay::containing(now())->startUtc();
        $counts = [];
        foreach ($this->sections() as $name => $section) {
            $rows = fn (): Builder => clone $section['rows'];
            $counts[$name] = [
                'year' => $rows()->count(), 'least' => $section['least'],
                'today' => $rows()->where($section['date'], '>=', $today)->count(), 'everyDay' => $section['everyDay'],
                'waiting' => $section['waiting'] === null ? null : $rows()->where($section['waiting'])->count(),
            ];
        }

        return $counts;
    }

    /** @return array<string, array{rows: Builder, date: string, least: int, everyDay: bool, waiting: ?Closure}> */
    private function sections(): array
    {
        $is = fn (string ...$states): Closure => fn (Builder $rows) => $rows->whereIn('status', $states);
        $places = fn (string $kind): Builder => DB::table('stores')->where('kind', $kind)->select('id');
        $betweenBranches = fn (Builder $rows) => $rows->whereIn('from_store_id', $places('physical'))->whereIn('to_store_id', $places('physical'));

        return [
            'Sales in the branches' => $this->section(DB::table('in_store_sales'), 'confirmed_at', 700, everyDay: true),
            'Returned sales of the branches' => $this->section(DB::table('in_store_sale_returns'), 'created_at', 24, everyDay: true, waiting: $is('draft')),
            'Online orders' => $this->section(DB::table('carts')->whereNotNull('placed_at'), 'placed_at', 200, everyDay: true, waiting: $is('new', 'processing', 'shipped')),
            'Parts of online orders the branches prepare' => $this->section(
                DB::table('order_item_allocations')->whereIn('store_id', $places('physical')), 'created_at', 60, everyDay: true, waiting: fn (Builder $rows) => $rows->whereIn('fulfillment_status', ['reserved', 'shortage']),
            ),
            'Messages about a part of an online order' => $this->section(DB::table('order_fulfillment_messages'), 'created_at', 30, everyDay: true),
            'Parcels refused at the door' => $this->section(DB::table('order_refusals'), 'refused_at', 8, waiting: fn (Builder $rows) => $rows->whereNull('received_at')),
            'Return requests from the website' => $this->section(DB::table('customer_return_requests'), 'submitted_at', 18, waiting: $is('open')),
            'Visits to return an online order' => $this->section(DB::table('customer_return_visits'), 'created_at', 20, waiting: $is('draft')),
            'Pieces a customer promised to bring' => $this->section(DB::table('customer_return_visit_items')->where('decision', 'promised'), 'created_at', 3, waiting: fn (Builder $rows) => $rows->whereNull('promise_resolution')),
            'Payments of the online store to the branches' => $this->section(DB::table('branch_settlements'), 'sent_at', 15, waiting: fn (Builder $rows) => $rows->whereNotIn('id', DB::table('branch_settlement_events')->select('branch_settlement_id'))),
            'Restock requests' => $this->section(DB::table('product_requests')->where('type', 'restock'), 'created_at', 200, everyDay: true, waiting: $is('pending', 'awaiting_purchase', 'partially_fulfilled')),
            'Pieces and products the branches asked to add' => $this->section(DB::table('product_requests')->where('type', 'addition')->where('decision', 'is not', 'direct_add'), 'created_at', 5, waiting: $is('pending')),
            'Changes of products the branches proposed' => $this->section(DB::table('product_requests')->where('type', 'modification'), 'created_at', 8, waiting: $is('pending')),
            'Pieces that came into the warehouse' => $this->section(DB::table('product_requests')->where('type', 'addition')->where('decision', 'direct_add'), 'created_at', 100),
            'Transfers from the warehouse' => $this->section(DB::table('stock_transfers')->whereIn('from_store_id', $places('warehouse')), 'created_at', 200, waiting: $is('awaiting_sender', 'in_transit', 'shortage')),
            'Transfers between the branches' => $this->section(DB::table('stock_transfers')->where($betweenBranches), 'created_at', 25, everyDay: true, waiting: $is('awaiting_sender', 'in_transit', 'shortage')),
            'Damaged pieces' => $this->section(DB::table('damaged_inventory_units'), 'created_at', 40, everyDay: true, waiting: $is('damaged')),
            'Vendor invoices' => $this->section(DB::table('vendor_invoices'), 'received_at', 60, everyDay: true, waiting: $is('open', 'on_hold')),
            'Vendor invoices of the online store' => $this->section(DB::table('vendor_invoices')->whereIn('store_id', $places('online')), 'received_at', 4),
            'Payments to vendors' => $this->section(DB::table('vendor_invoice_payments'), 'paid_at', 80, everyDay: true),
            'Expenses' => $this->section(DB::table('store_expenses'), 'paid_at', 150, everyDay: true),
            'Corrected expenses' => $this->section(DB::table('store_expense_corrections'), 'corrected_at', 10),
            'Corrected vendor invoices' => $this->section(
                DB::query()->fromSub(DB::table('vendor_invoice_payment_corrections')->select('created_at')
                    ->unionAll(DB::table('vendor_invoice_discount_corrections')->select('created_at'))->unionAll(DB::table('vendor_invoice_note_corrections')->select('created_at')), 'corrections'), 'created_at', 10,
            ),
            'Cash counts' => $this->section(
                DB::table('treasury_cash_counts'), 'counted_at', 100, everyDay: true, waiting: fn (Builder $rows) => $rows->where('variance_amount', '!=', 0)->whereNotIn('id', DB::table('treasury_variance_adjustments')->select('treasury_cash_count_id')),
            ),
            'Money from the branches to the management' => $this->section(DB::table('treasury_withdrawals'), 'posted_at', 80),
            'Money from the management to the branches' => $this->section(DB::table('treasury_fundings'), 'posted_at', 12),
            'Deposits of the management' => $this->section(DB::table('management_treasury_deposits'), 'posted_at', 12),
            'Spendings of the management' => $this->section(DB::table('management_treasury_spendings'), 'posted_at', 40, everyDay: true),
            'Movements of money taken back' => $this->section(DB::table('treasury_movement_reversals'), 'posted_at', 4),
            'Custom orders' => $this->section(DB::table('special_orders')->where('type', 'custom'), 'created_at', 20, everyDay: true, waiting: $is(...SpecialOrderStatus::OPEN)),
            'Wholesale requests' => $this->section(DB::table('special_orders')->where('type', 'wholesale'), 'created_at', 12, everyDay: true, waiting: $is(...SpecialOrderStatus::OPEN)),
            'Messages of the customers' => $this->section(
                DB::table('conversation_messages')->whereIn('conversation_id', DB::table('conversations')->where('kind', 'customer_support')->select('id')), 'created_at', 150, everyDay: true, waiting: $this->isUnanswered(...),
            ),
            'Messages inside the team' => $this->section(DB::table('conversation_messages')->whereIn('conversation_id', DB::table('conversations')->where('kind', 'direct_staff')->select('id')), 'created_at', 30, everyDay: true),
            'Messages from the contact page' => $this->section(DB::table('contact_us'), 'created_at', 10, waiting: $is('new')),
            'Reviews of the products' => $this->section(DB::table('rate_feedback_products'), 'created_at', 90, everyDay: true, waiting: $is('pending')),
            'Reviews of the store' => $this->section(DB::table('rate_feedbacks'), 'created_at', 18, everyDay: true, waiting: $is('pending')),
            'Discount codes' => $this->section(DB::table('coupons'), 'created_at', 6, waiting: fn (Builder $rows) => $rows->where('is_active', true)),
            'Discount codes of one customer' => $this->section(DB::table('special_coupons'), 'created_at', 4, waiting: fn (Builder $rows) => $rows->where('is_active', true)),
            'Customers' => $this->section(DB::table('customers'), 'created_at', 100, everyDay: true),
            'Wishes' => $this->section(DB::table('wish_lists'), 'created_at', 100, everyDay: true),
            'Carts that were not ordered' => $this->section(DB::table('carts')->where('status', 'in-progres'), 'created_at', 8, everyDay: true),
            'Notifications' => $this->section(DB::table('system_notifications'), 'created_at', 1000, everyDay: true),
        ];
    }

    /**
     * @param  string  $date  the column that says when a row happened
     * @param  int  $least  how many the year must have
     * @param  bool  $everyDay  whether today must have some
     * @param  Closure(Builder): mixed|null  $waiting  picks the rows that wait for somebody, null where nothing of this kind ever waits
     * @return array{rows: Builder, date: string, least: int, everyDay: bool, waiting: ?Closure}
     */
    private function section(Builder $rows, string $date, int $least, bool $everyDay = false, ?Closure $waiting = null): array
    {
        return ['rows' => $rows, 'date' => $date, 'least' => $least, 'everyDay' => $everyDay, 'waiting' => $waiting];
    }

    /** The last word of an open conversation is the customer's. */
    private function isUnanswered(Builder $messages): void
    {
        $messages->whereIn('id', DB::table('conversation_messages')->selectRaw('MAX(id)')->groupBy('conversation_id'))
            ->whereIn('conversation_id', DB::table('conversations')->where('status', 'open')->select('id'))
            ->whereIn('sender_user_id', DB::table('users')->where('type', 'customers')->select('id'));
    }
}
