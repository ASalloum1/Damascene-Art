<?php

namespace App\Http\Controllers\StoreManagers;

use App\Http\Controllers\Controller;
use App\Models\Coupon;
use App\Models\Product;
use App\Models\Store;
use App\Models\User;
use App\Services\Auth\EnsurePortalGrant;
use App\Services\Auth\PortalActorAccess;
use App\Services\backoffice\PointOfSaleService;
use App\Services\backoffice\PosCouponService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

class PosDraftController extends Controller
{
    public function edit(Request $request): JsonResponse
    {
        $data = $request->validate(['tab_id' => ['required', 'uuid'], 'revision' => ['required', 'integer', 'min:0']]);
        $storeId = $request->user()->storeManager?->store?->id;
        abort_unless($storeId, 403);
        $result = DB::transaction(function () use ($request, $data, $storeId): array {
            app(EnsurePortalGrant::class)->insideTransaction($request);
            $this->lockStore($storeId);
            $draft = DB::table('pos_drafts')->where('store_id', $storeId)->first();
            abort_unless($draft && $draft->session_id === $request->session()->getId() && $draft->tab_id === $data['tab_id']
                && in_array($draft->state, ['review', 'receipt'], true) && now()->lt($draft->lease_expires_at)
                && (int) $draft->revision === (int) $data['revision'], 409);
            $lines = $draft->state === 'receipt' ? [] : json_decode($draft->lines, true);
            $revision = $draft->revision + (int) ($draft->state === 'receipt');
            DB::table('pos_drafts')->where('id', $draft->id)->update([
                'state' => 'editing', 'generation' => $draft->generation + 1, 'revision' => $revision,
                'coupon' => $draft->state === 'receipt' ? null : $draft->coupon,
                'lines' => json_encode($lines), 'confirmation_key' => null, 'updated_at' => now(),
            ]);

            return ['state' => 'editing', 'revision' => $revision, /** @var list<array{product_id: int, quantity: int}> */ 'lines' => $lines];
        });

        return response()->json($result);
    }

    public function coupon(Request $request, PosCouponService $coupons): JsonResponse
    {
        $data = $request->validate([
            'tab_id' => ['required', 'uuid'], 'revision' => ['required', 'integer', 'min:0'],
            'coupon_code' => ['present', 'nullable', 'string', Coupon::CODE_RULE],
        ]);
        $storeId = $request->user()->storeManager?->store?->id;
        abort_unless($storeId, 403);
        $result = DB::transaction(function () use ($request, $data, $storeId, $coupons): array {
            app(EnsurePortalGrant::class)->insideTransaction($request);
            $this->lockStore($storeId);
            $draft = DB::table('pos_drafts')->where('store_id', $storeId)->first();
            abort_unless($draft && $draft->session_id === $request->session()->getId() && $draft->tab_id === $data['tab_id']
                && $draft->state === 'editing' && now()->lt($draft->lease_expires_at), 409);

            return $coupons->updateDraft($draft, $data['revision'], $data['coupon_code']);
        });

        return response()->json($result);
    }

    public function sale(Request $request): JsonResponse
    {
        $data = $request->validate([
            'tab_id' => ['required', 'uuid'], 'revision' => ['required', 'integer', 'min:0'],
            'confirmation_key' => ['required', 'uuid'], 'prices' => ['present', 'array'],
            'prices.*.product_id' => ['required', 'integer', 'distinct'], 'prices.*.unit_price' => ['required', 'numeric', 'min:0', 'decimal:0,2'],
            'final_total' => ['nullable', 'numeric', 'min:0', 'decimal:0,2'],
            'coupon_code' => ['nullable', 'string', Coupon::CODE_RULE],
        ]);
        $store = $request->user()->storeManager?->store;
        abort_unless($store instanceof Store, 403);
        $sale = DB::transaction(function () use ($request, $data, $store): array {
            app(EnsurePortalGrant::class)->insideTransaction($request);
            $this->lockStore($store->id);
            $draft = DB::table('pos_drafts')->where('store_id', $store->id)->first();
            abort_unless($draft && $draft->session_id === $request->session()->getId() && $draft->tab_id === $data['tab_id']
                && (int) $draft->revision === (int) $data['revision']
                && ($draft->state === 'review' || ($draft->state === 'receipt' && $draft->confirmation_key === $data['confirmation_key'])), 409);
            $lines = json_decode($draft->lines, true);
            abort_if(count($lines) === 0, 422);
            $prices = collect($data['prices'])->keyBy('product_id');
            abort_if($prices->keys()->diff(collect($lines)->pluck('product_id'))->isNotEmpty(), 422);
            $items = array_map(function ($line) use ($prices): array {
                $price = $prices->get($line['product_id']);

                return $price ? [...$line, 'unit_price' => $price['unit_price']] : $line;
            }, $lines);
            $payload = ['confirmation_key' => $data['confirmation_key'], 'items' => $items];
            $terms = json_decode($draft->coupon ?? 'null', true);
            $code = isset($data['coupon_code']) ? strtoupper(trim($data['coupon_code'])) : null;
            abort_if($terms && $code !== $terms['code'], 409);
            if ($code !== null) {
                $payload['coupon_code'] = $code;
                $payload['coupon_terms'] = $terms;
            }
            if (isset($data['final_total'])) {
                $payload['final_total'] = $data['final_total'];
            }
            $sale = app(PointOfSaleService::class)->confirmSale($store, $request->user(), $payload);
            DB::table('pos_drafts')->where('id', $draft->id)->update(['state' => 'receipt', 'confirmation_key' => $data['confirmation_key'], 'updated_at' => now()]);

            return $sale;
        });

        return response()->json(['sale' => $sale], 201);
    }

    public function review(Request $request): JsonResponse
    {
        $data = $request->validate(['tab_id' => ['required', 'uuid'], 'revision' => ['required', 'integer', 'min:0']]);
        $storeId = $request->user()->storeManager?->store?->id;
        abort_unless($storeId, 403);
        $result = DB::transaction(function () use ($request, $data, $storeId): array {
            app(EnsurePortalGrant::class)->insideTransaction($request);
            $this->lockStore($storeId);
            $draft = DB::table('pos_drafts')->where('store_id', $storeId)->first();
            abort_unless($draft && $draft->session_id === $request->session()->getId() && $draft->tab_id === $data['tab_id']
                && $draft->state === 'editing' && now()->lt($draft->lease_expires_at) && (int) $draft->revision === (int) $data['revision'], 409);
            DB::table('pos_drafts')->where('id', $draft->id)->update(['state' => 'review', 'generation' => $draft->generation + 1, 'updated_at' => now()]);

            return ['state' => 'review', /** @var int */ 'revision' => $draft->revision, /** @var list<array{product_id: int, quantity: int}> */ 'lines' => json_decode($draft->lines, true)];
        });

        return response()->json($result);
    }

    public function updateLine(Request $request): JsonResponse
    {
        $data = $request->validate([
            'tab_id' => ['required', 'uuid'], 'revision' => ['required', 'integer', 'min:0'],
            'product_id' => ['required', 'integer', 'min:1'], 'quantity' => ['required', 'integer', 'min:0'],
        ]);
        $store = $request->user()->storeManager?->store;
        abort_unless($store instanceof Store, 403);
        $result = DB::transaction(function () use ($request, $data, $store): array {
            app(EnsurePortalGrant::class)->insideTransaction($request);
            $this->lockStore($store->id);
            $draft = DB::table('pos_drafts')->where('store_id', $store->id)->first();
            abort_unless($draft && $draft->session_id === $request->session()->getId() && $draft->tab_id === $data['tab_id']
                && $draft->state === 'editing' && now()->lt($draft->lease_expires_at) && (int) $draft->revision === (int) $data['revision'], 409);
            $lines = json_decode($draft->lines, true);
            if ($data['quantity'] === 0) {
                abort_unless(collect($lines)->contains(fn ($line) => (int) $line['product_id'] === (int) $data['product_id']), 404);
            } else {
                $product = Product::query()->with(['stockBalances' => fn ($query) => $query->where('store_id', $store->id)])
                    ->whereKey($data['product_id'])->whereHas('stockBalances', fn ($query) => $query->where('store_id', $store->id))
                    ->where(fn ($query) => $query->whereNull('status')->orWhereNotIn('status', ['hidden', 'مخفي']))->first();
                abort_unless($product, 404);
                abort_if($data['quantity'] > ($product->stockBalances->first()?->availableQuantity() ?? 0), 409, 'Available stock changed.');
            }
            $lines = array_values(array_filter($lines, fn ($line) => (int) $line['product_id'] !== (int) $data['product_id']));
            if ($data['quantity'] > 0) {
                $lines[] = ['product_id' => (int) $data['product_id'], 'quantity' => (int) $data['quantity']];
            }
            $revision = $draft->revision + 1;
            DB::table('pos_drafts')->where('id', $draft->id)->update(['lines' => json_encode($lines), 'revision' => $revision, 'updated_at' => now()]);

            return ['revision' => $revision, /** @var list<array{product_id: int, quantity: int}> */ 'lines' => $lines];
        });

        return response()->json($result);
    }

    public function acknowledge(Request $request, int $id): JsonResponse
    {
        $data = $request->validate(['tab_id' => ['required', 'uuid']]);
        $store = $request->user()->storeManager?->store;
        abort_unless($store instanceof Store, 403);
        $result = DB::transaction(function () use ($request, $data, $store, $id): array {
            app(EnsurePortalGrant::class)->insideTransaction($request);
            $this->lockStore($store->id);
            $draft = DB::table('pos_drafts')->where('store_id', $store->id)->first();
            abort_unless($draft && $draft->session_id === $request->session()->getId() && $draft->tab_id === $data['tab_id']
                && $draft->state === 'editing' && $draft->phone_ready && now()->lt($draft->lease_expires_at), 409, 'POS is not ready.');
            $scan = DB::table('pos_phone_scans')->where('id', $id)->where('draft_id', $draft->id)->first();
            abort_unless($scan && (int) $scan->generation === (int) $draft->generation, 409);
            if ($scan->status !== 'pending') {
                return json_decode($scan->result, true);
            }
            abort_unless(now()->lt($scan->expires_at), 409, 'Scan expired.');
            $device = DB::table('pos_phone_devices')->where('id', $scan->device_id)->where('store_id', $store->id)
                ->where('expires_at', '>', now())->first();
            abort_unless($device && DB::table('personal_access_tokens')->where('id', $device->token_id)->where('expires_at', '>', now())->exists(), 409);
            $owner = User::query()->find($device->user_id);
            abort_unless($owner && $owner->type === 'store-manager' && PortalActorAccess::isActive($owner)
                && (int) $owner->storeManager?->store?->id === (int) $store->id, 409);
            $product = collect(app(PointOfSaleService::class)->searchProducts($store, $scan->code))
                ->first(fn ($item) => strtoupper($item['qr_code'] ?? '') === $scan->code);
            $lines = json_decode($draft->lines, true);
            $index = $product ? array_search($product['id'], array_column($lines, 'product_id'), true) : false;
            $quantity = $index === false ? 0 : $lines[$index]['quantity'];
            if (! $product) {
                $result = ['outcome' => 'not_found'];
            } elseif ($quantity >= $product['available_quantity']) {
                $result = ['outcome' => 'stock_limit', 'name' => $product['name'], 'quantity' => $quantity];
            } else {
                $quantity++;
                if ($index === false) {
                    $lines[] = ['product_id' => $product['id'], 'quantity' => $quantity];
                } else {
                    $lines[$index]['quantity'] = $quantity;
                }
                DB::table('pos_drafts')->where('id', $draft->id)->update(['lines' => json_encode($lines), 'revision' => $draft->revision + 1, 'updated_at' => now()]);
                $result = ['outcome' => 'added', 'product_id' => $product['id'], 'name' => $product['name'], 'quantity' => $quantity];
            }
            DB::table('pos_phone_scans')->where('id', $scan->id)->update(['status' => 'completed', 'result' => json_encode($result), 'updated_at' => now()]);
            DB::table('pos_phone_devices')->where('id', $device->id)->update(['last_scanned_at' => now(), 'scan_count' => DB::raw('scan_count + 1'), 'updated_at' => now()]);

            return $result;
        });

        return response()->json($result)->header('Cache-Control', 'no-store');
    }

    public function lease(Request $request): JsonResponse
    {
        $data = $request->validate(['tab_id' => ['required', 'uuid'], 'realtime_ready' => ['sometimes', 'boolean']]);
        $storeId = $request->user()->storeManager?->store?->id;
        abort_unless($storeId, 403);
        $draft = DB::transaction(function () use ($request, $data, $storeId): object {
            app(EnsurePortalGrant::class)->insideTransaction($request);
            $this->lockStore($storeId);
            $draft = DB::table('pos_drafts')->where('store_id', $storeId)->first();
            $sameOwner = $draft && $draft->session_id === $request->session()->getId()
                && $draft->tab_id === $data['tab_id'] && (int) $draft->user_id === (int) $request->user()->id;
            abort_if($draft && now()->lt($draft->lease_expires_at) && ! $sameOwner, 409, 'POS is already open in another tab.');
            if (! $draft) {
                $id = DB::table('pos_drafts')->insertGetId([
                    'store_id' => $storeId, 'user_id' => $request->user()->id, 'session_id' => $request->session()->getId(),
                    'auth_version' => $request->user()->session_version, 'tab_id' => $data['tab_id'],
                    'generation' => 1, 'revision' => 0, 'state' => 'editing', 'phone_ready' => $data['realtime_ready'] ?? false, 'lines' => '[]',
                    'lease_expires_at' => now()->addSeconds(15), 'created_at' => now(), 'updated_at' => now(),
                ]);
            } else {
                $id = $draft->id;
                $newGeneration = ! $sameOwner || $draft->state !== 'editing' || now()->gte($draft->lease_expires_at)
                    || ($draft->phone_ready && ! ($data['realtime_ready'] ?? false));
                DB::table('pos_drafts')->where('id', $id)->update([
                    'user_id' => $request->user()->id, 'session_id' => $request->session()->getId(),
                    'auth_version' => $request->user()->session_version, 'tab_id' => $data['tab_id'],
                    'generation' => $draft->generation + (int) $newGeneration, 'state' => $draft->state === 'suspended' ? 'editing' : $draft->state,
                    'phone_ready' => $data['realtime_ready'] ?? false,
                    'lease_expires_at' => now()->addSeconds(15), 'updated_at' => now(),
                ]);
            }

            return DB::table('pos_drafts')->where('id', $id)->first();
        });

        $lines = json_decode($draft->lines, true);
        $products = Product::query()->with(['stockBalances' => fn ($query) => $query->where('store_id', $storeId)])
            ->whereIn('id', array_column($lines, 'product_id'))->whereHas('stockBalances', fn ($query) => $query->where('store_id', $storeId))
            ->get()->map(fn (Product $product): array => [
                'id' => $product->id, 'name' => $product->name, 'image' => $product->image,
                'price' => (float) ($product->new_price ?? $product->old_price ?? 0),
                'qr_code' => $product->qr_code, 'available_quantity' => $product->stockBalances->first()?->availableQuantity() ?? 0,
            ]);

        $sale = $draft->state === 'receipt' && $draft->confirmation_key
            ? app(PointOfSaleService::class)->savedSale($request->user()->storeManager->store, $draft->confirmation_key)
            : null;

        return response()->json([
            /** @var 'editing'|'review'|'receipt' */
            'state' => $draft->state,
            /** @var int */
            'generation' => $draft->generation,
            /** @var int */
            'revision' => $draft->revision,
            /** @var list<array{product_id: int, quantity: int}> */
            'lines' => $lines,
            'products' => $products,
            'sale' => $sale,
            /** @var array{id: int, code: string, type: string, value: float}|null */
            'coupon' => json_decode($draft->coupon ?? 'null', true),
        ]);
    }

    public function release(Request $request): Response
    {
        $data = $request->validate(['tab_id' => ['required', 'uuid']]);
        $storeId = $request->user()->storeManager?->store?->id;
        abort_unless($storeId, 403);
        DB::transaction(function () use ($request, $data, $storeId): void {
            app(EnsurePortalGrant::class)->insideTransaction($request);
            $this->lockStore($storeId);
            $draft = DB::table('pos_drafts')->where('store_id', $storeId)->where('session_id', $request->session()->getId())
                ->where('tab_id', $data['tab_id'])->first();
            abort_unless($draft, 409);
            DB::table('pos_drafts')->where('id', $draft->id)->update(['state' => $draft->state === 'editing' ? 'suspended' : $draft->state, 'lease_expires_at' => now(), 'generation' => $draft->generation + 1, 'updated_at' => now()]);
        });

        return response()->noContent();
    }

    private function lockStore(int $storeId): void
    {
        $store = DB::table('stores')->where('id', $storeId);
        if (DB::connection()->getDriverName() === 'sqlite') {
            $store->update(['id' => DB::raw('id')]);
        } else {
            $store->lockForUpdate()->first();
        }
    }
}
