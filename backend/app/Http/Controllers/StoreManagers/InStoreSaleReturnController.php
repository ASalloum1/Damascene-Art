<?php

namespace App\Http\Controllers\StoreManagers;

use App\Http\Controllers\Controller;
use App\Models\Store;
use App\Services\returns\InStoreSaleReturnService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class InStoreSaleReturnController extends Controller
{
    public function __construct(private readonly InStoreSaleReturnService $returns) {}

    private function store(Request $request): Store
    {
        return $request->user()->storeManager?->store ?? abort(403);
    }

    public function sales(Request $request): array
    {
        if (! $request->has('invoice')) {
            return ['data' => $this->returns->recent($this->store($request))];
        }

        $data = $request->validate([
            /** The number on the receipt, such as `POS-12`. Without it the answer is the latest sales. */
            'invoice' => ['required', 'string', 'regex:/^POS-[0-9]{1,19}$/i'],
        ]);

        return ['data' => $this->returns->lookup($this->store($request), (int) substr($data['invoice'], 4))];
    }

    public function drafts(Request $request): array
    {
        return ['data' => $this->returns->drafts($this->store($request))];
    }

    public function save(Request $request, ?int $id = null): JsonResponse
    {
        $data = $request->validate([
            'sale_id' => ['required', 'integer', 'min:1'],
            /** Required when a saved return is changed, and refused for a new one. */
            'revision' => [$id ? 'required' : 'prohibited', 'integer', 'min:1'],
            'items' => ['required', 'array', 'min:1'],
            'items.*' => ['array:sale_item_id,unit_ordinal,outcome,amount,rejected_condition'],
            'items.*.sale_item_id' => ['required', 'integer', 'min:1'],
            'items.*.unit_ordinal' => ['required', 'integer', 'min:1'],
            'items.*.outcome' => ['required', 'in:sellable,damaged,rejected'],
            'items.*.rejected_condition' => ['sometimes', 'prohibited_unless:items.*.outcome,rejected', 'in:good,damaged'],
            'items.*.amount' => ['sometimes', 'required', 'regex:/^[0-9]{1,12}(?:\.[0-9]{1,2})?$/D'],
            'actual_paid' => ['prohibited'],
        ]);

        return response()->json(['data' => $this->returns->save($this->store($request), $request->user(), $data, $id)], $id ? 200 : 201);
    }

    public function discard(Request $request, int $id): array
    {
        $data = $request->validate(['revision' => ['required', 'integer', 'min:1']]);
        $this->returns->discard($this->store($request), $id, (int) $data['revision']);

        return ['data' => ['id' => $id]];
    }

    public function confirm(Request $request, int $id): array
    {
        $data = $request->validate([
            'revision' => ['required', 'integer', 'min:1'],
            'items' => ['prohibited'], 'actual_paid' => ['prohibited'],
        ]);

        return ['data' => $this->returns->confirm($this->store($request), $request->user(), $id, (int) $data['revision'])];
    }
}
