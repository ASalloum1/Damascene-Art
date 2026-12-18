<?php

namespace App\Services\returns;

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
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;

class CustomerReturnRequestService
{
    /** @param array<string, mixed> $data @return array<string, mixed> */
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
            $this->assertReturnWindowOpen($order);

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

    /** A customer request is new: no promise exempts it from the window. */
    private function assertReturnWindowOpen(Cart $order): void
    {
        OrderReturnWindow::assertOpen($order);
    }

    /** @return array<string, mixed>|null */
    public function customerSummary(Customer $customer, int $cartId): ?array
    {
        $request = CustomerReturnRequest::query()
            ->with('items.productCart')
            ->where('customer_id', $customer->id)
            ->where('cart_id', $cartId)
            ->latest('id')
            ->first();

        return $request ? $this->mapCustomerRequest($request) : null;
    }

    /** @return array<string, mixed> */
    public function managerIndex(?string $search): array
    {
        $query = trim((string) $search);
        $requestQuery = CustomerReturnRequest::query()
            ->with(['order', 'customer.user', 'items.productCart'])
            ->when($query === '', fn ($builder) => $builder->where('status', 'open'))
            ->when($query !== '', function ($builder) use ($query): void {
                $like = '%'.$query.'%';
                $builder->where(function ($matches) use ($like): void {
                    $matches->where('reference_code', 'like', $like)
                        ->orWhereHas('order', fn ($order) => $order->where('order_number', 'like', $like))
                        ->orWhereHas('customer.user', fn ($user) => $user->where('first_name', 'like', $like)->orWhere('last_name', 'like', $like)->orWhere('phone', 'like', $like)->orWhere('email', 'like', $like));
                });
            })
            ->latest('submitted_at')
            ->limit(100)
            ->get();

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

        $openPromises = $openPromisesQuery->orderBy('created_at')->limit(100)->get();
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
            'requests' => $requestQuery->map(fn (CustomerReturnRequest $request): array => $this->mapManagerRequest(
                $request,
                (float) ($paidByOrder[$request->cart_id] ?? 0),
                $visitsByOrder->get($request->cart_id, collect()),
                $noDefectRefusals,
            ))->all(),
            'open_promises' => $openPromises->map(fn (CustomerReturnVisitItem $item): array => $this->mapPromise($item))->all(),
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
                return ['followup' => $this->mapPromise($item->load(['visit.order', 'visit.store', 'returnRequestItem.returnRequest']))];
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

            return ['followup' => $this->mapPromise($item->fresh(['visit.order', 'visit.store', 'returnRequestItem.returnRequest', 'productCart']))];
        });
    }

    /** @return array<string, mixed> */
    private function mapCustomerRequest(CustomerReturnRequest $request): array
    {
        return [
            'id' => (int) $request->id,
            'reference_code' => $request->reference_code,
            'status' => $request->status,
            'submitted_at' => $request->submitted_at?->toISOString(),
            'closed_at' => $request->closed_at?->toISOString(),
            'items' => $request->items->map(fn (CustomerReturnRequestItem $item): array => [
                'id' => (int) $item->id,
                'product_cart_id' => (int) $item->product_cart_id,
                'unit_ordinal' => (int) $item->unit_ordinal,
                'product' => [
                    'name' => $item->productCart?->product_snapshot['name'] ?? null,
                    'image' => $item->productCart?->product_snapshot['image'] ?? null,
                ],
                'reason' => $item->reason,
                'note' => $item->note,
                'status' => $item->status,
            ])->values()->all(),
        ];
    }

    /**
     * @param  Collection<int, CustomerReturnVisit>  $visits
     * @param  array<int, int>  $noDefectRefusals  the list's preloaded counts (#303)
     * @return array<string, mixed>
     */
    private function mapManagerRequest(CustomerReturnRequest $request, float $totalPaid, $visits, array $noDefectRefusals): array
    {
        $customerUser = $request->customer?->user;

        return [
            ...$this->mapCustomerRequest($request),
            'order' => [
                'id' => (int) $request->cart_id,
                'order_number' => $request->order?->order_number,
            ],
            'customer' => $customerUser ? [
                'name' => trim($customerUser->first_name.' '.$customerUser->last_name),
                'phone' => $customerUser->phone,
                'email' => $customerUser->email,
                'no_defect_refusals' => NoDefectRefusalCounts::of($request->customer_id, $noDefectRefusals),
            ] : null,
            'total_actual_paid' => $totalPaid,
            'visits' => $visits->map(fn (CustomerReturnVisit $visit): array => [
                'id' => (int) $visit->id,
                'store' => $visit->store ? ['id' => (int) $visit->store->id, 'name' => $visit->store->name] : null,
                'actual_paid' => (float) $visit->actual_paid,
                'confirmed_at' => $visit->confirmed_at?->toISOString(),
            ])->values()->all(),
        ];
    }

    /** @return array<string, mixed> */
    private function mapPromise(CustomerReturnVisitItem $item): array
    {
        $visit = $item->visit;

        return [
            'id' => (int) $item->id,
            'order' => $visit?->order ? ['id' => (int) $visit->order->id, 'order_number' => $visit->order->order_number] : null,
            'store' => $visit?->store ? ['id' => (int) $visit->store->id, 'name' => $visit->store->name] : null,
            'product_cart_id' => (int) $item->product_cart_id,
            'unit_ordinal' => (int) $item->unit_ordinal,
            'gross_unit_amount' => (float) $item->gross_unit_amount,
            'product' => [
                'name' => $item->product_snapshot['name'] ?? $item->productCart?->product_snapshot['name'] ?? null,
                'image' => $item->product_snapshot['image'] ?? $item->productCart?->product_snapshot['image'] ?? null,
            ],
            'reason' => $item->reason,
            'note' => $item->note,
            'promise_resolution' => $item->promise_resolution,
            'promise_resolution_note' => $item->promise_resolution_note,
            'return_request' => $item->returnRequestItem?->returnRequest ? [
                'id' => (int) $item->returnRequestItem->returnRequest->id,
                'reference_code' => $item->returnRequestItem->returnRequest->reference_code,
            ] : null,
            'created_at' => $item->created_at?->toISOString(),
        ];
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
