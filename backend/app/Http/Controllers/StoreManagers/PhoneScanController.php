<?php

namespace App\Http\Controllers\StoreManagers;

use App\Events\PosPhoneScanRequested;
use App\Http\Controllers\Controller;
use App\Http\Requests\Pos\PhoneCouponRequest;
use App\Http\Requests\Pos\PhoneScanRequest;
use App\Models\User;
use App\Services\Auth\PortalActorAccess;
use App\Services\backoffice\PosCouponService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class PhoneScanController extends Controller
{
    private function rejectScan(string $reason): never
    {
        abort(response()->json(['message' => 'POS is not ready.', 'readiness' => $reason], 409)
            ->header('Cache-Control', 'no-store'));
    }

    private function lockDevice(object $device): void
    {
        $ownerLock = DB::table('users')->where('id', $device->user_id);
        if (DB::connection()->getDriverName() === 'sqlite') { // SQLite only
            $ownerLock->update(['session_version' => DB::raw('session_version')]);
        } else {
            $ownerLock->lockForUpdate()->first();
        }
        $store = DB::table('stores')->where('id', $device->store_id);
        if (DB::connection()->getDriverName() === 'sqlite') { // SQLite only
            $store->update(['id' => DB::raw('id')]);
        } else {
            $store->lockForUpdate()->first();
        }
        $activeDevice = DB::table('pos_phone_devices')->where('id', $device->id)->where('store_id', $device->store_id)
            ->where('expires_at', '>', now())->first();
        $activeToken = $activeDevice && DB::table('personal_access_tokens')->where('id', $activeDevice->token_id)
            ->where('expires_at', '>', now())->exists();
        $owner = $activeDevice ? User::query()->find($activeDevice->user_id) : null;
        abort_unless($activeToken && $owner && $owner->type === 'store-manager'
            && PortalActorAccess::isActive($owner)
            && (int) $owner->storeManager?->store?->id === (int) $device->store_id, 401);
    }

    private function readyDraft(object $device): object
    {
        $draft = DB::table('pos_drafts')->where('store_id', $device->store_id)->lockForUpdate()->first();
        if (! $draft) {
            $this->rejectScan('away');
        }
        $grant = DB::table(config('session.table'))->where('id', $draft->session_id)->where('scope', 'staff')
            ->where('user_id', $draft->user_id)->where('auth_version', $draft->auth_version)->where('expires_at', '>', now())
            ->where(fn ($query) => $query->whereNull('absolute_expires_at')->orWhere('absolute_expires_at', '>', now()))->exists();
        $user = DB::table('users')->where('id', $draft->user_id)->where('session_version', $draft->auth_version)
            ->where('type', 'store-manager')->whereRaw('LOWER(TRIM(status)) IN (?, ?, ?, ?)', PortalActorAccess::ACTIVE_STATUSES)->exists();
        $reason = match (true) {
            ! $grant || ! $user => 'logged_out',
            ! now()->lt($draft->lease_expires_at) => 'away',
            $draft->state === 'review' => 'review',
            $draft->state === 'receipt' => 'receipt',
            $draft->state !== 'editing' => 'away',
            ! $draft->phone_ready => 'offline',
            default => null,
        };
        if ($reason !== null) {
            $this->rejectScan($reason);
        }

        return $draft;
    }

    public function coupon(PhoneCouponRequest $request, PosCouponService $coupons): JsonResponse
    {
        $data = $request->validated();
        $device = $request->attributes->get('phone.device');
        $result = DB::transaction(function () use ($coupons, $data, $device): array {
            $this->lockDevice($device);
            $draft = $this->readyDraft($device);
            abort_unless((int) $draft->generation === (int) $data['generation'], 409);
            $updated = $coupons->updateDraft($draft, $data['revision'], $data['coupon_code']);

            return ['revision' => $updated['revision'], /** @var string|null */ 'coupon_code' => $updated['coupon']['code'] ?? null];
        });

        return response()->json($result)->header('Cache-Control', 'no-store');
    }

    public function store(PhoneScanRequest $request): JsonResponse
    {
        $data = $request->validated();
        $device = $request->attributes->get('phone.device');
        [$scan, $created] = DB::transaction(function () use ($device, $data): array {
            $this->lockDevice($device);
            $previous = DB::table('pos_phone_scans')->where('device_id', $device->id)->where('request_id', $data['request_id'])->first();
            if ($previous) {
                abort_unless($previous->code === strtoupper($data['code']), 409);

                return [$previous, false];
            }
            $draft = $this->readyDraft($device);
            $id = DB::table('pos_phone_scans')->insertGetId([
                'request_id' => $data['request_id'], 'device_id' => $device->id, 'draft_id' => $draft->id,
                'generation' => $draft->generation, 'code' => strtoupper($data['code']), 'status' => 'pending',
                'expires_at' => now()->addSeconds(10), 'created_at' => now(), 'updated_at' => now(),
            ]);

            return [DB::table('pos_phone_scans')->where('id', $id)->first(), true];
        });
        $draft = DB::table('pos_drafts')->where('id', $scan->draft_id)->first();
        if ($created && $scan->status === 'pending' && $draft && now()->lt($scan->expires_at)) {
            event(new PosPhoneScanRequested($draft->user_id, $draft->session_id, $draft->auth_version, $scan->id));
        }

        return response()->json([
            /** @var int */
            'scan_id' => $scan->id,
            /** @var string */
            'request_id' => $scan->request_id,
            /** @var 'pending'|'completed' */
            'status' => $scan->status,
        ], 202)->header('Cache-Control', 'no-store');
    }

    public function show(Request $request, string $requestId): JsonResponse
    {
        $device = $request->attributes->get('phone.device');
        $scan = DB::table('pos_phone_scans')->where('device_id', $device->id)->where('request_id', $requestId)->first();
        abort_unless($scan, 404);
        $status = $scan->status === 'pending' && now()->gte($scan->expires_at) ? 'expired' : $scan->status;

        return response()->json([
            /** @var 'pending'|'completed'|'expired' */
            'status' => $status,
            /** @var array{outcome: 'added'|'stock_limit'|'not_found', product_id?: int, name?: string, quantity?: int}|null */
            'result' => $scan->result ? json_decode($scan->result, true) : null,
        ])->header('Cache-Control', 'no-store');
    }
}
