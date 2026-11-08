<?php

namespace App\Http\Controllers\customers;

use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Customer;
use App\Services\customers\CustomerPortalService;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class PortalController extends Controller
{
    use ValidatesApiRequests;

    public function __construct(
        private readonly CustomerPortalService $customerPortalService,
    ) {
    }

    public function search(Request $request): JsonResponse
    {
        try {
            return response()->json([
                'message' => 'Search results retrieved successfully.',
                'data' => $this->customerPortalService->searchProducts(
                    $request->query('q'),
                    $request->integer('category_id') ?: null,
                    $request->integer('store_id') ?: null,
                ),
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Customer search failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to search products right now.',
            ], 500);
        }
    }

    public function categoryProducts(Category $category): JsonResponse
    {
        try {
            $category->loadMissing('store');

            return response()->json([
                'message' => 'Category products retrieved successfully.',
                'data' => [
                    'category' => [
                        'id' => $category->id,
                        'name' => $category->name,
                        'store' => $category->store ? [
                            'id' => $category->store->id,
                            'name' => $category->store->name,
                        ] : null,
                    ],
                    'products' => $this->customerPortalService->categoryProducts($category),
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Customer category products failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve category products right now.',
            ], 500);
        }
    }

    public function account(Request $request): JsonResponse
    {
        try {
            /** @var Customer $customer */
            $customer = $request->user()->customer;

            return response()->json([
                'message' => 'Account summary retrieved successfully.',
                'data' => $this->customerPortalService->accountSummary($customer),
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Customer account summary failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve account summary right now.',
            ], 500);
        }
    }

    public function showProfile(Request $request): JsonResponse
    {
        try {
            return response()->json([
                'message' => 'Profile retrieved successfully.',
                'data' => [
                    'profile' => $this->customerPortalService->profile($request->user()->customer),
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Customer profile retrieval failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve profile right now.',
            ], 500);
        }
    }

    public function updateProfile(Request $request): JsonResponse
    {
        try {
            $data = $this->validateApiRequest($request, [
                'first_name' => ['sometimes', 'string', 'max:255'],
                'last_name' => ['sometimes', 'string', 'max:255'],
                'email' => ['sometimes', 'email', 'max:255', 'unique:users,email,'.$request->user()->id],
                'phone' => ['sometimes', 'nullable', 'string', 'max:255'],
                'address' => ['sometimes', 'nullable', 'string'],
            ]);

            return response()->json([
                'message' => 'Profile updated successfully.',
                'data' => [
                    'profile' => $this->customerPortalService->updateProfile($request->user()->customer, $data),
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Customer profile update failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to update profile right now.',
            ], 500);
        }
    }

    public function updatePassword(Request $request): JsonResponse
    {
        try {
            $data = $this->validateApiRequest($request, [
                'current_password' => ['required', 'string'],
                'password' => ['required', 'string', 'min:8', 'confirmed'],
            ]);

            $this->customerPortalService->updatePassword(
                $request->user(),
                $data['current_password'],
                $data['password'],
            );

            return response()->json([
                'message' => 'Password updated successfully.',
            ]);
        } catch (HttpException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], $exception->getStatusCode());
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Customer password update failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to update password right now.',
            ], 500);
        }
    }

    public function cartSummary(Request $request): JsonResponse
    {
        try {
            return response()->json([
                'message' => 'Cart summary retrieved successfully.',
                'data' => $this->customerPortalService->cartSummary($request->user()->customer),
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Customer cart summary failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve cart summary right now.',
            ], 500);
        }
    }

    public function orders(Request $request): JsonResponse
    {
        try {
            return response()->json([
                'message' => 'Orders retrieved successfully.',
                'data' => [
                    'orders' => $this->customerPortalService->orders($request->user()->customer),
                ],
            ]);
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Customer orders retrieval failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve orders right now.',
            ], 500);
        }
    }

    public function showOrder(Request $request, int $cart): JsonResponse
    {
        try {
            return response()->json([
                'message' => 'Order retrieved successfully.',
                'data' => [
                    'order' => $this->customerPortalService->showOrder($request->user()->customer, $cart),
                ],
            ]);
        } catch (HttpException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], $exception->getStatusCode());
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Customer order retrieval failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve order right now.',
            ], 500);
        }
    }

    public function trackOrder(Request $request, int $cart): JsonResponse
    {
        try {
            return response()->json([
                'message' => 'Order tracking retrieved successfully.',
                'data' => [
                    'order' => $this->customerPortalService->trackOrder($request->user()->customer, $cart),
                ],
            ]);
        } catch (HttpException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], $exception->getStatusCode());
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Customer order tracking failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to retrieve tracking information right now.',
            ], 500);
        }
    }

    public function checkout(Request $request): JsonResponse
    {
        try {
            $data = $this->validateApiRequest($request, [
                'first_name' => ['required', 'string', 'max:255'],
                'last_name' => ['required', 'string', 'max:255'],
                'country' => ['nullable', 'string', 'max:255'],
                'street' => ['nullable', 'string', 'max:255'],
                'city' => ['nullable', 'string', 'max:255'],
                'zip_code' => ['nullable', 'string', 'max:255'],
                'phone' => ['required', 'string', 'max:255'],
                'address_id' => ['nullable', 'integer', 'exists:addresses,id'],
                'shipping_type' => ['required', 'string', 'max:255'],
                'wrapping_type' => ['nullable', 'string', 'max:255'],
                'payment_method' => ['required', 'string', 'max:255'],
                'note' => ['nullable', 'string'],
                'status' => ['nullable', 'string', 'max:255'],
            ]);

            return response()->json([
                'message' => 'Order placed successfully.',
                'data' => [
                    'order' => $this->customerPortalService->checkout($request->user()->customer, $data),
                ],
            ], 201);
        } catch (HttpException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
            ], $exception->getStatusCode());
        } catch (HttpResponseException|ValidationException $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::error('Customer checkout failed.', [
                'message' => $exception->getMessage(),
                'file' => $exception->getFile(),
                'line' => $exception->getLine(),
            ]);

            return response()->json([
                'message' => 'Unable to place order right now.',
            ], 500);
        }
    }
}
