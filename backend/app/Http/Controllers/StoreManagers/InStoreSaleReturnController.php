<?php

namespace App\Http\Controllers\StoreManagers;

use App\Http\Controllers\Controller;
use App\Http\Requests\Pos\ConfirmSaleReturnRequest;
use App\Http\Requests\Pos\DiscardSaleReturnRequest;
use App\Http\Requests\Pos\ListSalesRequest;
use App\Http\Requests\Pos\SaveSaleReturnRequest;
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

    public function sales(ListSalesRequest $request): array
    {
        if (! $request->has('invoice')) {
            return ['data' => $this->returns->recent($this->store($request))];
        }

        return ['data' => $this->returns->lookup($this->store($request), (int) substr($request->validated('invoice'), 4))];
    }

    public function drafts(Request $request): array
    {
        return ['data' => $this->returns->drafts($this->store($request))];
    }

    public function save(SaveSaleReturnRequest $request, ?int $id = null): JsonResponse
    {
        return response()->json(['data' => $this->returns->save($this->store($request), $request->user(), $request->validated(), $id)], $id ? 200 : 201);
    }

    public function discard(DiscardSaleReturnRequest $request, int $id): array
    {
        $this->returns->discard($this->store($request), $id, (int) $request->validated('revision'));

        return ['data' => ['id' => $id]];
    }

    public function confirm(ConfirmSaleReturnRequest $request, int $id): array
    {
        return ['data' => $this->returns->confirm($this->store($request), $request->user(), $id, (int) $request->validated('revision'))];
    }
}
