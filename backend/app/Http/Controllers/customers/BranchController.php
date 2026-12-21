<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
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
            $time = $now->format('H:i');
            $branches = Store::query()
                ->where('kind', 'physical')
                ->whereNotNull('lat')
                ->whereNotNull('lng')
                ->orderBy('id')
                ->get()
                ->filter(fn (Store $store): bool => ApiPresenter::normalizeStoreStatus($store->status) === 'active')
                ->map(function (Store $store) use ($now, $time): array {
                    $hours = $store->openingHours();

                    return [
                        ...$store->only(['id', 'name', 'address', 'description', 'phone', 'landline', 'lat', 'lng']),
                        'english_name' => $store->englishDisplay('name'),
                        'english_address' => $store->englishDisplay('address'),
                        'english_description' => $store->englishDisplay('description'),
                        ...$hours,
                        'open' => ! in_array($now->dayOfWeek, $hours['off'], true)
                            && $time >= $hours['opens'] && $time < $hours['closes'],
                    ];
                })->values();

            return response()->json(['branches' => $branches]);
        }, 'Unable to retrieve branches right now.', 'BranchController::index failed.');
    }
}
