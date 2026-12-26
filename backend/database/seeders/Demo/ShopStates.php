<?php

namespace Database\Seeders\Demo;

use App\Models\Store;
use App\Models\User;
use App\Services\backoffice\BackofficeService;
use App\Services\shared\NotificationService;
use App\Support\SpecialOrderStatus;
use Illuminate\Support\Facades\DB;

/**
 * What a visitor of the demo shop must be able to find on its pages (#420): each stage of an order, a
 * return, a transfer, a custom order or wholesale request and so on at least once, and nothing that still waits for a
 * service outside the shop.
 */
final readonly class ShopStates
{
    private const ORDER_STAGES = ['new', 'processing', 'shipped', 'completed', 'cancelled', 'refused', 'returned'];

    /** More unread notifications than this look like a shop nobody works in. */
    private const MOST_UNREAD = 40;

    public function __construct(private BackofficeService $office) {}

    /** @return list<string> what is missing or does not belong, empty when the shop is ready to be shown */
    public function problems(): array
    {
        $problems = [];
        foreach ($this->wanted() as $state => $rows) {
            if ($rows === 0) {
                $problems[] = "The shop has no {$state}.";
            }
        }
        foreach ($this->unwanted() as $state => $rows) {
            if ($rows > 0) {
                $problems[] = "The shop has {$rows} {$state}.";
            }
        }
        foreach ($this->unread() as $reader => $rows) {
            if ($rows === 0 || $rows > self::MOST_UNREAD) {
                $problems[] = "{$reader} has {$rows} unread notifications, and 1 to ".self::MOST_UNREAD.' are wanted.';
            }
        }

        return $problems;
    }

    /** @return array<string, int> the number of rows in each state */
    private function wanted(): array
    {
        $states = [];
        foreach (self::ORDER_STAGES as $stage) {
            $states["order that is {$stage}"] = DB::table('carts')->where('status', $stage)->count();
        }
        foreach (SpecialOrderStatus::all() as $stage) {
            $states["custom order or wholesale request that is {$stage}"] = DB::table('special_orders')->where('status', $stage)->count();
        }
        foreach (['awaiting_sender', 'in_transit', 'shortage', 'received'] as $stage) {
            $states["stock transfer that is {$stage}"] = DB::table('stock_transfers')->where('status', $stage)->count();
        }
        $parts = DB::table('order_item_allocations')->join('product_carts', 'product_carts.id', '=', 'product_cart_id')->join('carts', 'carts.id', '=', 'cart_id')
            ->join('stores', 'stores.id', '=', 'order_item_allocations.store_id')->where('stores.kind', 'physical')->whereIn('carts.status', ['new', 'processing']);
        foreach (['reserved' => 'a branch prepares', 'in_transit' => 'is on its way from a branch', 'shortage' => 'a branch does not have'] as $stage => $words) {
            $states["part of an order that {$words}"] = (clone $parts)->where('fulfillment_status', $stage)->count();
        }

        return $states + [
            'open cart' => DB::table('carts')->where('status', 'in-progres')->count(),
            'refused parcel on its way back' => DB::table('order_refusals')->whereNull('received_at')->count(),
            'refused parcel that came back' => DB::table('order_refusals')->whereNotNull('received_at')->count(),
            'return request no branch has seen' => DB::table('customer_return_requests')->where('status', 'open')->whereNotIn('id', DB::table('customer_return_visits')->whereNotNull('customer_return_request_id')->select('customer_return_request_id'))->count(),
            'return the branch has not finished' => DB::table('customer_return_visits')->where('status', 'draft')->count(),
            'finished return' => DB::table('customer_return_visits')->where('status', 'confirmed')->count(),
            'piece the customer promised to bring back' => DB::table('customer_return_visit_items')->where('decision', 'promised')->whereNull('promise_resolution')->count(),
            'in-store sale return the branch has not finished' => DB::table('in_store_sale_returns')->where('status', 'draft')->count(),
            'finished in-store sale return' => DB::table('in_store_sale_returns')->where('status', 'confirmed')->count(),
            'payment to a branch that has not arrived' => DB::table('branch_settlements')->whereNotIn('id', DB::table('branch_settlement_events')->select('branch_settlement_id'))->count(),
            'payment that arrived short and waits for the admin' => $this->openShortfalls(),
            'payment a branch received' => DB::table('branch_settlement_events')->where('event_type', 'receipt')->count(),
            'damaged piece' => DB::table('damaged_inventory_units')->where('status', 'damaged')->count(),
            'repaired piece' => DB::table('damaged_inventory_units')->where('status', 'released')->count(),
            'pieces lost on the way' => DB::table('stock_transfer_events')->where('event_type', 'lost')->count(),
            'restock request nobody has answered' => DB::table('product_requests')->where('type', 'restock')->where('status', 'pending')->count(),
            'restock request that waits for a purchase' => DB::table('product_requests')->where('type', 'restock')->where('status', 'awaiting_purchase')->count(),
            'product change that waits for the admin' => DB::table('product_requests')->where('type', 'modification')->where('status', 'pending')->count(),
            'product with a few pieces left' => DB::query()->fromSub(DB::table('store_stock_balances')->selectRaw('SUM(quantity) AS pieces')->groupBy('product_id'), 'left')->whereBetween('pieces', [1, NotificationService::LOW_STOCK])->count(),
            'sold-out product' => DB::table('products')->whereNotIn('id', DB::table('store_stock_balances')->where('quantity', '>', 0)->select('product_id'))->count(),
            'review about a product that waits for a decision' => DB::table('rate_feedback_products')->where('status', 'pending')->whereNotNull('feedback')->count(),
            'review about the store that waits for a decision' => DB::table('rate_feedbacks')->where('status', 'pending')->whereNotNull('feedback')->count(),
            'published review' => DB::table('rate_feedback_products')->where('status', 'published')->count(),
            'cash count that is short and not settled' => DB::table('treasury_cash_counts')->where('variance_amount', '!=', 0)->whereNotIn('id', DB::table('treasury_variance_adjustments')->select('treasury_cash_count_id'))->count(),
            'cash count the admin settled' => DB::table('treasury_variance_adjustments')->count(),
            'open vendor invoice' => DB::table('vendor_invoices')->where('status', 'open')->count(),
            'vendor invoice on hold' => DB::table('vendor_invoices')->where('status', 'on_hold')->count(),
            'closed vendor invoice' => DB::table('vendor_invoices')->where('status', 'closed')->count(),
            'message of a customer that waits for an answer' => $this->unansweredMessages(),
            'conversation inside the team' => DB::table('conversations')->where('kind', 'direct_staff')->count(),
        ];
    }

    /** @return array<string, int> */
    private function unwanted(): array
    {
        return [
            'jobs waiting in the queue' => DB::table('jobs')->count(),
            'reviews waiting for the analysis' => DB::table('rate_feedback_products')->where('analysis_status', 'pending')->count() + DB::table('rate_feedbacks')->where('analysis_status', 'pending')->count(),
            'products without English texts' => DB::table('products')->where(fn ($query) => $query->whereNull('name_en')->orWhereNull('details_en'))->count(),
            'products without a photo' => DB::table('products')->whereNotIn('id', DB::table('product_images')->select('product_id'))->count(),
            'categories without an English name' => DB::table('categories')->whereNull('name_en')->count(),
        ];
    }

    private function openShortfalls(): int
    {
        return DB::table('branch_settlements')->joinSub(
            DB::table('branch_settlement_events')->selectRaw('branch_settlement_id, SUM(amount) AS settled')->groupBy('branch_settlement_id'), 'events', 'events.branch_settlement_id', '=', 'branch_settlements.id',
        )->whereColumn('settled', '<', 'sent_amount')->count();
    }

    private function unansweredMessages(): int
    {
        $last = DB::table('conversation_messages')->selectRaw('MAX(id)')->groupBy('conversation_id');

        return DB::table('conversation_messages')->join('conversations', 'conversations.id', '=', 'conversation_id')->join('users', 'users.id', '=', 'sender_user_id')
            ->where('kind', 'customer_support')->where('conversations.status', 'open')->whereIn('conversation_messages.id', $last)->where('users.type', 'customers')->count();
    }

    /** @return array<string, int> the unread notifications of each member of the staff */
    private function unread(): array
    {
        $lists = [
            'The admin' => $this->office->notifications(null, User::query()->where('type', 'admin')->first()),
            'The online manager' => $this->office->onlineManagerNotifications(User::query()->where('type', 'online-manager')->first()),
        ];
        foreach (Store::query()->with('manager.user')->where('kind', 'physical')->get() as $branch) {
            $lists[$branch->name_en ?? $branch->name] = $this->office->notifications($branch, $branch->manager?->user);
        }

        return array_map(fn (array $list): int => count(array_filter($list, fn (array $notification): bool => ! $notification['read'])), $lists);
    }
}
