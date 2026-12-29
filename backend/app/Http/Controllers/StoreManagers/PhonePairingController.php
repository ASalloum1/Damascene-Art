<?php

namespace App\Http\Controllers\StoreManagers;

use App\Http\Controllers\Controller;
use App\Http\Requests\Pos\PairPhoneRequest;
use App\Http\Requests\Pos\RenamePhoneRequest;
use App\Models\Store;
use App\Models\User;
use App\Services\Auth\EnsurePortalGrant;
use App\Services\Auth\PortalActorAccess;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class PhonePairingController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $storeId = $request->user()->storeManager?->store?->id;
        abort_unless($storeId, 403);
        $devices = DB::table('pos_phone_devices')->where('store_id', $storeId)
            ->where('expires_at', '>', now())->orderBy('id')
            ->get(['id', 'label', 'device_name', 'expires_at', 'last_scanned_at', 'last_seen_at', 'scan_count']);

        return response()->json([
            /** @var list<array{id: int, label: string, device_name: string|null, expires_at: string, last_scanned_at: string|null, last_seen_at: string|null, scan_count: int}> */
            'devices' => $devices,
            'pos_ready' => $this->readyDraft(Store::findOrFail($storeId)) !== null,
        ])->header('Cache-Control', 'no-store');
    }

    public function rename(RenamePhoneRequest $request, int $id): JsonResponse
    {
        $storeId = $request->user()->storeManager?->store?->id;
        abort_unless($storeId, 403);
        $label = trim($request->validated('label'));
        abort_if($label === '', 422);
        DB::transaction(function () use ($request, $id, $storeId, $label): void {
            app(EnsurePortalGrant::class)->insideTransaction($request);
            $updated = DB::table('pos_phone_devices')->where('id', $id)->where('store_id', $storeId)
                ->where('expires_at', '>', now())->update(['label' => $label, 'updated_at' => now()]);
            abort_unless($updated, 404);
        });

        return response()->json(['label' => $label]);
    }

    public function revoke(Request $request, ?int $id = null): Response
    {
        $storeId = $request->user()->storeManager?->store?->id;
        abort_unless($storeId, 403);
        DB::transaction(function () use ($request, $storeId, $id): void {
            app(EnsurePortalGrant::class)->insideTransaction($request);
            $store = DB::table('stores')->where('id', $storeId);
            if (DB::connection()->getDriverName() === 'sqlite') { // SQLite only
                $store->update(['id' => DB::raw('id')]);
            } else {
                $store->lockForUpdate()->first();
            }
            $query = DB::table('pos_phone_devices')->where('store_id', $storeId);
            if ($id !== null) {
                $query->where('id', $id);
            }
            $tokens = $query->pluck('token_id');
            abort_if($id !== null && $tokens->isEmpty(), 404);
            DB::table('personal_access_tokens')->whereIn('id', $tokens)->delete();
        });

        return response()->noContent();
    }

    public function phone(Request $request): JsonResponse
    {
        $device = $request->attributes->get('phone.device');
        $store = Store::findOrFail($device->store_id);
        $draft = $this->readyDraft($store);

        return response()->json([
            /** @var string */
            'label' => $device->label,
            /** @var string */
            'store_name' => $store->name,
            'branch_disabled' => ! $store->isActive(),
            /** @var string */
            'expires_at' => $device->expires_at,
            'ready' => $draft !== null,
            /** @var int|null */
            'generation' => $draft?->generation,
            /** @var int|null */
            'revision' => $draft?->revision,
            /** @var string|null */
            'coupon_code' => json_decode($draft?->coupon ?? 'null', true)['code'] ?? null,
        ])->header('Cache-Control', 'no-store');
    }

    private function readyDraft(Store $store): ?object
    {
        if (! $store->isActive()) {
            return null;
        }
        $draft = DB::table('pos_drafts')->where('store_id', $store->id)->where('state', 'editing')->where('phone_ready', true)->where('lease_expires_at', '>', now())->first();
        $ready = $draft && DB::table(config('session.table'))->where('id', $draft->session_id)->where('scope', 'staff')
            ->where('user_id', $draft->user_id)->where('auth_version', $draft->auth_version)->where('expires_at', '>', now())
            ->where(fn ($query) => $query->whereNull('absolute_expires_at')->orWhere('absolute_expires_at', '>', now()))->exists()
            && DB::table('users')->where('id', $draft->user_id)->where('session_version', $draft->auth_version)
                ->where('type', 'store-manager')->whereRaw('LOWER(TRIM(status)) IN (?, ?, ?, ?)', PortalActorAccess::ACTIVE_STATUSES)->exists();

        return $ready ? $draft : null;
    }

    public function heartbeat(Request $request): JsonResponse
    {
        $device = $request->attributes->get('phone.device');
        DB::table('pos_phone_devices')->where('id', $device->id)->update(['last_seen_at' => now()]);

        return $this->phone($request);
    }

    public function end(Request $request): Response
    {
        $device = $request->attributes->get('phone.device');
        DB::transaction(function () use ($request, $device): void {
            $owner = DB::table('users')->where('id', $device->user_id);
            if (DB::connection()->getDriverName() === 'sqlite') { // SQLite only
                $owner->update(['session_version' => DB::raw('session_version')]);
            } else {
                $owner->lockForUpdate()->first();
            }
            $store = DB::table('stores')->where('id', $device->store_id);
            if (DB::connection()->getDriverName() === 'sqlite') { // SQLite only
                $store->update(['id' => DB::raw('id')]);
            } else {
                $store->lockForUpdate()->first();
            }
            $request->attributes->get('phone.token')->delete();
        });

        return response()->noContent();
    }

    public function issue(Request $request): JsonResponse
    {
        $store = $request->user()->storeManager?->store;
        abort_unless($store, 403);
        $secret = Str::random(64);

        $id = DB::transaction(function () use ($request, $store, $secret): int {
            app(EnsurePortalGrant::class)->insideTransaction($request);
            $lockedStore = DB::table('stores')->where('id', $store->id);
            if (DB::connection()->getDriverName() === 'sqlite') { // SQLite only
                $lockedStore->update(['id' => DB::raw('id')]);
            } else {
                $lockedStore->lockForUpdate()->first();
            }
            DB::table('pos_phone_pairing_codes')->where('store_id', $store->id)->whereNull('consumed_at')
                ->update(['consumed_at' => now(), 'updated_at' => now()]);

            return DB::table('pos_phone_pairing_codes')->insertGetId([
                'store_id' => $store->id,
                'user_id' => $request->user()->id,
                'session_id' => $request->session()->getId(),
                'auth_version' => $request->user()->session_version,
                'code_hash' => hash('sha256', $secret),
                'expires_at' => now()->addSeconds(120),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        });

        return response()->json(['id' => $id, 'code' => $secret, 'expires_in' => 120], 201)->header('Cache-Control', 'no-store');
    }

    public function pairingStatus(Request $request, int $id): JsonResponse
    {
        $storeId = $request->user()->storeManager?->store?->id;
        abort_unless($storeId, 403);
        $pairing = DB::table('pos_phone_pairing_codes')->where('id', $id)->where('store_id', $storeId)
            ->where('user_id', $request->user()->id)->where('session_id', $request->session()->getId())->first();
        abort_unless($pairing, 404);
        $status = $pairing->consumed_at ? 'consumed' : (now()->gte($pairing->expires_at) ? 'expired' : 'pending');

        return response()->json(['status' => $status])->header('Cache-Control', 'no-store');
    }

    public function redeem(PairPhoneRequest $request): JsonResponse
    {
        $data = $request->validated();
        $hash = hash('sha256', $data['code']);
        $candidate = DB::table('pos_phone_pairing_codes')->where('code_hash', $hash)->first(['store_id', 'user_id']);
        abort_unless($candidate, 422, 'Pairing code is invalid or expired.');
        $storeId = $candidate->store_id;

        $token = DB::transaction(function () use ($data, $hash, $storeId, $candidate): string {
            $owner = DB::table('users')->where('id', $candidate->user_id);
            if (DB::connection()->getDriverName() === 'sqlite') { // SQLite only
                $owner->update(['session_version' => DB::raw('session_version')]);
            } else {
                $owner->lockForUpdate()->first();
            }
            $storeQuery = DB::table('stores')->where('id', $storeId);
            if (DB::connection()->getDriverName() === 'sqlite') { // SQLite only
                $storeQuery->update(['id' => DB::raw('id')]);
            } else {
                $storeQuery->lockForUpdate()->first();
            }
            $pairing = DB::table('pos_phone_pairing_codes')->where('code_hash', $hash)->lockForUpdate()->first();
            abort_unless($pairing && ! $pairing->consumed_at && now()->lt($pairing->expires_at), 422, 'Pairing code is invalid or expired.');
            $user = User::query()->find($pairing->user_id);
            $grant = DB::table(config('session.table'))->where('id', $pairing->session_id)
                ->where('scope', 'staff')->where('user_id', $pairing->user_id)
                ->where('auth_version', $pairing->auth_version)->where('expires_at', '>', now())
                ->where(fn ($query) => $query->whereNull('absolute_expires_at')->orWhere('absolute_expires_at', '>', now()))->exists();
            abort_unless($user && PortalActorAccess::isActive($user) && $user->type === 'store-manager'
                && (int) $user->session_version === (int) $pairing->auth_version
                && (int) $user->storeManager?->store?->id === (int) $storeId && $grant, 422, 'Pairing code is invalid or expired.');
            $count = DB::table('pos_phone_devices')->where('store_id', $storeId)->where('expires_at', '>', now())->count();
            abort_if($count >= 5, 422, 'The branch already has five paired phones.');
            $expiresAt = now()->addDays(7);
            $issued = $user->createToken('paired-phone', ['pos:scan'], $expiresAt);
            DB::table('pos_phone_devices')->insert([
                'store_id' => $storeId, 'user_id' => $user->id, 'token_id' => $issued->accessToken->id,
                'label' => trim($data['label']), 'device_name' => $data['device_name'] ?? null,
                'expires_at' => $expiresAt, 'created_at' => now(), 'updated_at' => now(),
            ]);
            DB::table('pos_phone_pairing_codes')->where('id', $pairing->id)->update(['consumed_at' => now(), 'updated_at' => now()]);

            return $issued->plainTextToken;
        });

        return response()->json([/** @var string */ 'token' => $token], 201)->header('Cache-Control', 'no-store');
    }
}
