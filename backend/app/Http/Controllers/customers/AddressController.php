<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Controller;
use App\Http\Requests\customers\DeleteAddressRequest;
use App\Http\Requests\customers\StoreAddressRequest;
use App\Models\Customer;
use App\Services\customers\AddressService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

class AddressController extends Controller
{
    public function __construct(
        private readonly AddressService $addressService,
    ) {
    }

    public function index(Request $request): JsonResponse
    {
        try {
            /** @var Customer $customer */
            $customer = $request->user()->customer;

            return response()->json([
                'message' => 'Addresses retrieved successfully.',
                'data' => [
                    'addresses' => $this->addressService->index($customer),
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Address index failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve addresses right now.',
            ], 500);
        }
    }

    public function store(StoreAddressRequest $request): JsonResponse
    {
        try {
            $address = $this->addressService->store(
                $request->user()->customer,
                $request->validated(),
            );

            return response()->json([
                'message' => 'Address created successfully.',
                'data' => [
                    'address' => $address,
                ],
            ], 201);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Address store failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to create address right now.',
            ], 500);
        }
    }

    public function destroy(DeleteAddressRequest $request): JsonResponse
    {
        try {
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
                    'address' => $address,
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Address delete failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to delete address right now.',
            ], 500);
        }
    }
}
