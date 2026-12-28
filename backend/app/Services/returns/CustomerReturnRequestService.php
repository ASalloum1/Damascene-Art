<?php

namespace App\Services\returns;

use App\Http\Resources\Returns\CustomerReturnRequestResource;
use App\Http\Resources\Returns\ManagerReturnRequestResource;
use App\Http\Resources\Returns\ReturnFollowUpResource;
use App\Models\Cart;
use App\Models\Customer;
use App\Models\CustomerReturnRequest;
use App\Models\CustomerReturnRequestItem;
use App\Models\CustomerReturnUnitAcceptance;
use App\Models\CustomerReturnVisit;
use App\Models\CustomerReturnVisitItem;
use App\Models\Store;
use App\Models\User;
use App\Services\online\NoDefectRefusalCounts;
use App\Support\ApiPresenter;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class CustomerReturnRequestService
{
    private const LISTED = 100;

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     *
     * @scramble-return CustomerReturnRequestResource
     */
    public function submit(Customer $customer, int $cartId, array $data): array
    {
        return DB::transaction(function () use ($customer, $cartId, $data): array {
            $order = Cart::query()
                ->with('productCarts')
                ->where('customer_id', $customer->id)
                ->whereKey($cartId)
                ->lockForUpdate()
                ->first();

            if (! $order) {
                throw new HttpException(404, 'Order not found for your account.');
            }

            if (ApiPresenter::normalizeOrderStatus($order->status) !== 'completed') {
                throw ValidationException::withMessages([
                    'order' => 'A return request is available after the order is delivered.',
                ]);
            }
            // A customer request is new: no promise exempts it from the window (#297).
            OrderReturnWindow::assertOpen($order);

            if (CustomerReturnRequest::query()->where('cart_id', $order->id)->where('status', 'open')->exists()) {
                throw new HttpException(409, 'This order already has an open return request.');
            }

            if (! $order->order_number) {
                // Saving the number is not an update of the order: it keeps the legacy return-window start.
                Cart::withoutTimestamps(fn () => $order->forceFill(['order_number' => ApiPresenter::orderNumber($order)])->save());
            }

            $lines = $order->productCarts->keyBy('id');
            $seen = [];
            foreach ($data['items'] as $index => $item) {
                $line = $lines->get((int) $item['product_cart_id']);
                $ordinal = (int) $item['unit_ordinal'];
                if (! $line || $ordinal < 1 || $ordinal > (int) $line->count) {
                    throw ValidationException::withMessages([
                        "items.{$index}.unit_ordinal" => 'Select a unit from this delivered order.',
                    ]);
                }

                $key = $line->id.':'.$ordinal;
                if (isset($seen[$key])) {
                    throw ValidationException::withMessages([
                        "items.{$index}.unit_ordinal" => 'A purchased unit can only be requested once.',
                    ]);
                }
                $seen[$key] = true;

                if (CustomerReturnUnitAcceptance::query()->where('product_cart_id', $line->id)->where('unit_ordinal', $ordinal)->exists()) {
                    throw ValidationException::withMessages([
                        "items.{$index}.unit_ordinal" => 'This unit has already been accepted at a branch.',
                    ]);
                }
            }

            $request = CustomerReturnRequest::query()->create([
                'cart_id' => $order->id,
                'customer_id' => $customer->id,
                'reference_code' => $this->referenceCode($order),
                'status' => 'open',
                'submitted_at' => now(),
            ]);

            foreach ($data['items'] as $item) {
                CustomerReturnRequestItem::query()->create([
                    'customer_return_request_id' => $request->id,
                    'product_cart_id' => (int) $item['product_cart_id'],
                    'unit_ordinal' => (int) $item['unit_ordinal'],
                    'reason' => $item['reason'],
                    'note' => $item['note'] ?? null,
                    'status' => 'requested',
                ]);
            }

            return $this->customerSummary($customer, (int) $order->id);
        });
    }

    /** @return array<string, mixed>|null */
    public function customerSummary(Customer $customer, int $cartId): ?array
    {
        $request = CustomerReturnRequest::query()
            ->with(['items.productCart', 'order'])
            ->where('customer_id', $customer->id)
            ->where('cart_id', $cartId)
            ->latest('id')
            ->first();

        return $request ? CustomerReturnRequestResource::make($request)->resolve() : null;
    }

    /** @return array<string, mixed> */
    public function managerIndex(?string $search): array
    {
        $query = trim((string) $search);
        $matching = CustomerReturnRequest::query()
            ->when($query === '', fn ($builder) => $builder->where('status', 'open'))
            ->when($query !== '', function ($builder) use ($query): void {
                $like = '%'.$query.'%';
                $builder->where(function ($matches) use ($like): void {
                    $matches->where('reference_code', 'like', $like)
                        ->orWhereHas('order', fn ($order) => $order->where('order_number', 'like', $like))
                        ->orWhereHas('customer.user', fn ($user) => $user->where('first_name', 'like', $like)->orWhere('last_name', 'like', $like)->orWhere('phone', 'like', $like)->orWhere('email', 'like', $like));
                });
            });
        $requestQuery = $matching->clone()->with(['order', 'customer.user', 'items.productCart'])->latest('submitted_at')->limit(self::LISTED)->get();

        $cartIds = $requestQuery->pluck('cart_id')->unique()->map(fn (int|string $id): int => (int) $id)->values();
        $paidByOrder = $cartIds->isEmpty()
            ? collect()
            : CustomerReturnVisit::query()->whereIn('cart_id', $cartIds)->where('status', 'confirmed')->selectRaw('cart_id, SUM(actual_paid) as total_paid')->groupBy('cart_id')->pluck('total_paid', 'cart_id');

        $visitsByOrder = $cartIds->isEmpty()
            ? collect()
            : CustomerReturnVisit::query()->with('store:id,name')->whereIn('cart_id', $cartIds)->where('status', 'confirmed')->orderBy('confirmed_at')->get()->groupBy('cart_id');

        $openPromisesQuery = CustomerReturnVisitItem::query()
            ->with(['visit.order', 'visit.store', 'returnRequestItem.returnRequest', 'productCart'])
            ->where('decision', 'promised')
            ->whereNull('promise_resolution')
            ->whereHas('visit', fn ($visit) => $visit->where('status', 'confirmed'));
        if ($query !== '') {
            $like = '%'.$query.'%';
            $openPromisesQuery->where(function ($matches) use ($like): void {
                $matches->whereHas('visit.order', fn ($order) => $order->where('order_number', 'like', $like))
                    ->orWhereHas('returnRequestItem.returnRequest', fn ($request) => $request->where('reference_code', 'like', $like));
            });
        }

        $openPromises = $openPromisesQuery->clone()->orderBy('created_at')->limit(self::LISTED)->get();
        $storeBalances = DB::table('treasury_movements')
            ->selectRaw('store_id, SUM(signed_amount) as balance')
            ->groupBy('store_id')
            ->pluck('balance', 'store_id');
        $treasuryByStore = Store::query()->orderBy('name')->get(['id', 'name'])->map(fn (Store $store): array => [
            'store' => ['id' => (int) $store->id, 'name' => $store->name],
            'balance' => (float) ($storeBalances[$store->id] ?? 0),
        ])->all();

        $noDefectRefusals = NoDefectRefusalCounts::forCustomers($requestQuery->pluck('customer_id'));

        return [
            /** @var list<ManagerReturnRequestResource> */
            'requests' => $requestQuery->map(fn (CustomerReturnRequest $request): array => ManagerReturnRequestResource::make(
                $request,
                (float) ($paidByOrder[$request->cart_id] ?? 0),
                $visitsByOrder->get($request->cart_id, collect()),
                $noDefectRefusals,
            )->resolve())->all(),
            // The lists stop at a hundred: with these the page says that there are more.
            /** @var int */
            'requests_total' => $matching->count(),
            'open_promises_total' => $openPromisesQuery->count(),
            'open_promises' => $openPromises->map(fn (CustomerReturnVisitItem $item): array => ReturnFollowUpResource::make($item)->resolve())->all(),
            'total_actual_paid' => (float) $paidByOrder->sum(),
            'treasury_by_store' => $treasuryByStore,
        ];
    }

    /** @return array<string, mixed> */
    public function closePromise(User $user, int $visitItemId, ?string $note): array
    {
        return DB::transaction(function () use ($user, $visitItemId, $note): array {
            $item = CustomerReturnVisitItem::query()
                ->with(['visit', 'returnRequestItem.returnRequest', 'productCart'])
                ->whereKey($visitItemId)
                ->whereHas('visit', fn ($query) => $query->where('status', 'confirmed'))
                ->lockForUpdate()
                ->first();
            if (! $item || $item->decision !== 'promised') {
                throw new HttpException(404, 'The open return follow-up was not found.');
            }

            if ($item->promise_resolution === 'retained') {
                return ['followup' => ReturnFollowUpResource::make($item->load(['visit.order', 'visit.store', 'returnRequestItem.returnRequest']))->resolve()];
            }
            if ($item->promise_resolution !== null) {
                throw new HttpException(409, 'This return follow-up has already been resolved.');
            }

            $item->forceFill([
                'promise_resolution' => 'retained',
                'promise_resolution_note' => $note,
                'promise_resolved_by_user_id' => $user->id,
                'promise_resolved_at' => now(),
            ])->save();

            if ($item->returnRequestItem) {
                $requestItem = $item->returnRequestItem;
                $requestItem->forceFill(['status' => 'retained'])->save();
                $this->closeRequestIfComplete($requestItem->returnRequest);
            }

            return ['followup' => ReturnFollowUpResource::make($item->fresh(['visit.order', 'visit.store', 'returnRequestItem.returnRequest', 'productCart']))->resolve()];
        });
    }

    private function closeRequestIfComplete(?CustomerReturnRequest $request): void
    {
        if (! $request || $request->items()->whereNotIn('status', ['received', 'rejected', 'retained', 'closed'])->exists()) {
            return;
        }

        $request->forceFill(['status' => 'closed', 'closed_at' => now()])->save();
    }

    private function referenceCode(Cart $order): string
    {
        do {
            $code = 'RET-'.$order->id.'-'.Str::upper(Str::random(6));
        } while (CustomerReturnRequest::query()->where('reference_code', $code)->exists());

        return $code;
    }
}
