<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\DeleteAddressRequest;
use App\Http\Requests\customers\StoreAddressRequest;
use App\Http\Requests\customers\UpdateAddressRequest;
use App\Http\Resources\Accounts\AddressResource;
use App\Models\Address;
use App\Models\Customer;
use App\Services\customers\AddressService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AddressController extends Controller
{
    public function __construct(
        private readonly AddressService $addressService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            /** @var Customer $customer */
            $customer = $request->user()->customer;

            return response()->json([
                'message' => 'Addresses retrieved successfully.',
                'data' => [
                    'addresses' => $this->addressService->index($customer)
                        ->map(fn (Address $address): array => AddressResource::make($address)->resolve())->all(),
                ],
            ]);
        }, 'Unable to retrieve addresses right now.', 'Address index failed.');
    }

    public function store(StoreAddressRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $address = $this->addressService->store(
                $request->user()->customer,
                $request->validated(),
            );

            return response()->json([
                'message' => 'Address created successfully.',
                'data' => [
                    'address' => AddressResource::make($address)->resolve(),
                ],
            ], 201);
        }, 'Unable to create address right now.', 'Address store failed.');
    }

    public function update(UpdateAddressRequest $request, int $address): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $address): JsonResponse {
            $updated = $this->addressService->update(
                $request->user()->customer,
                $address,
                $request->validated(),
            );

            if (! $updated) {
                return response()->json([
                    'message' => 'Address not found for your account.',
                ], 404);
            }

            return response()->json([
                'message' => 'Address updated successfully.',
                'data' => [
                    'address' => AddressResource::make($updated)->resolve(),
                ],
            ]);
        }, 'Unable to update address right now.', 'Address update failed.');
    }

    public function destroy(DeleteAddressRequest $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $address = $this->addressService->delete(
                $request->user()->customer,
                $request->integer('address_id'),
            );

            if (! $address) {
                return response()->json([
                    'message' => 'Address not found for your account.',
                ], 404);
            }

            return response()->json([
                'message' => 'Address deleted successfully.',
                'data' => [
                    'address' => AddressResource::make($address)->resolve(),
                ],
            ]);
        }, 'Unable to delete address right now.', 'Address delete failed.');
    }
}
