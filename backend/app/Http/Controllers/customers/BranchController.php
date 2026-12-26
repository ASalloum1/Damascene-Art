<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Resources\Stores\BranchResource;
use App\Models\Store;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;
use Illuminate\Http\JsonResponse;

class BranchController extends Controller
{
    public function index(): JsonResponse
    {
        return $this->handleRequestFailure(function (): JsonResponse {
            $now = now(BusinessDay::timezone());
            $branches = Store::query()
                ->where('kind', 'physical')
                ->whereNotNull('lat')
                ->whereNotNull('lng')
                ->orderBy('id')
                ->get()
                ->filter(fn (Store $store): bool => ApiPresenter::normalizeStoreStatus($store->status) === 'active')
                ->map(fn (Store $store): array => BranchResource::make($store, $now)->resolve())
                ->values();

            return response()->json(['branches' => $branches]);
        }, 'Unable to retrieve branches right now.', 'BranchController::index failed.');
    }
}
