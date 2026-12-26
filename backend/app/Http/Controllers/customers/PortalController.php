<?php

namespace App\Http\Controllers\customers;

use App\Exceptions\StockUnavailableException;
use App\Http\Controllers\Concerns\ValidatesApiRequests;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\CustomerAccountRequest;
use App\Models\Category;
use App\Models\Customer;
use App\Services\customers\CustomerPortalService;
use App\Services\customers\ProfilePhotoService;
use App\Services\returns\CustomerReturnRequestService;
use App\Support\Countries;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class PortalController extends Controller
{
    use ValidatesApiRequests;

    private const SHIPPING_RULES = [
        'shipping_type' => ['required', 'string', 'in:standard'],
        'wrapping_type' => ['missing'],
    ];

    public function __construct(
        private readonly CustomerPortalService $customerPortalService,
        private readonly CustomerReturnRequestService $returnRequestService,
    ) {}

    public function search(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            return response()->json([
                'message' => 'Search results retrieved successfully.',
                'data' => $this->customerPortalService->searchProducts(
                    $request->query('q'),
                    $request->integer('category_id') ?: null,
                    $request->boolean('sold_out'),
                ),
            ]);
        }, 'Unable to search products right now.', 'Customer search failed.');
    }

    public function similarProducts(int $product): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Similar products retrieved successfully.',
            'data' => [
                'products' => $this->customerPortalService->similarProducts($product),
            ],
        ]), 'Unable to retrieve similar products right now.', 'Customers.PortalController.similarProducts', translateHttpExceptions: true);
    }

    public function categoryProducts(Category $category): JsonResponse
    {
        abort_unless($category->is_active, 404);

        return $this->handleRequestFailure(function () use ($category): JsonResponse {
            return response()->json([
                'message' => 'Category products retrieved successfully.',
                'data' => [
                    // No supplying branch for customers (ADR 0041).
                    'category' => [
                        'id' => $category->id,
                        'name' => $category->name,
                        'english_name' => $category->english_name,
                    ],
                    'products' => $this->customerPortalService->categoryProducts($category),
                ],
            ]);
        }, 'Unable to retrieve category products right now.', 'Customer category products failed.');
    }

    public function account(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            /** @var Customer $customer */
            $customer = $request->user()->customer;

            $summary = $this->customerPortalService->accountSummary($customer);
            $summary['profile'] = ProfilePhotoService::withPhoto($summary['profile'], $request->user());

            return response()->json([
                'message' => 'Account summary retrieved successfully.',
                'data' => $summary,
            ]);
        }, 'Unable to retrieve account summary right now.', 'Customer account summary failed.');
    }

    public function showProfile(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            return response()->json([
                'message' => 'Profile retrieved successfully.',
                'data' => [
                    'profile' => ProfilePhotoService::withPhoto($this->customerPortalService->profile($request->user()->customer), $request->user()),
                    'profile_photo_limits' => ProfilePhotoService::limits(),
                ],
            ]);
        }, 'Unable to retrieve profile right now.', 'Customer profile retrieval failed.');
    }

    public function updateProfile(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'first_name' => ['sometimes', 'string', CustomerAccountRequest::NO_NUL_BYTE, 'max:255'],
                'last_name' => ['sometimes', 'string', CustomerAccountRequest::NO_NUL_BYTE, 'max:255'],
                'email' => ['sometimes', ...CustomerAccountRequest::EMAIL],
                'phone' => ['sometimes', 'nullable', 'string', CustomerAccountRequest::NO_NUL_BYTE, 'max:255'],
                'address' => ['sometimes', 'nullable', 'string', CustomerAccountRequest::NO_NUL_BYTE],
            ]);

            $profile = $this->customerPortalService->updateProfile($request->user()->customer, $data, $request->getPreferredLanguage(['ar', 'en']));

            return response()->json([
                'message' => 'Profile updated successfully.',
                'data' => ['profile' => ProfilePhotoService::withPhoto($profile, $request->user())],
            ]);
        }, 'Unable to update profile right now.', 'Customer profile update failed.');
    }

    /** The link sent to the new email stops working. */
    public function cancelEmailChange(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'Email change cancelled.',
            'data' => ['profile' => ProfilePhotoService::withPhoto($this->customerPortalService->cancelEmailChange($request->user()->customer), $request->user())],
        ]), 'Unable to cancel the email change right now.', 'Customers.PortalController.cancelEmailChange');
    }

    public function updatePassword(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'current_password' => ['required', 'string'],
                'password' => CustomerAccountRequest::NEW_PASSWORD,
            ]);

            $this->customerPortalService->updatePassword(
                $request->user(),
                $data['current_password'],
                $data['password'],
            );
            if ($request->attributes->has('portal.scope')) {
                $request->attributes->set('portal.ended', true);
            }

            return response()->json([
                'message' => 'Password updated successfully.',
            ]);
        }, 'Unable to update password right now.', 'Customer password update failed.', translateHttpExceptions: true);
    }

    public function cartSummary(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            return response()->json([
                'message' => 'Cart summary retrieved successfully.',
                'data' => $this->customerPortalService->cartSummary($request->user()->customer),
            ]);
        }, 'Unable to retrieve cart summary right now.', 'Customer cart summary failed.');
    }

    public function checkoutQuote(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'address_id' => ['required', 'integer', 'exists:addresses,id'],
                ...self::SHIPPING_RULES,
            ]);

            return response()->json([
                'message' => 'Checkout quote calculated successfully.',
                'data' => $this->customerPortalService->checkoutQuote($request->user()->customer, $data),
            ]);
        }, 'Unable to calculate checkout quote right now.', 'Customer checkout quote failed.', translateHttpExceptions: true);
    }

    public function orders(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            return response()->json([
                'message' => 'Orders retrieved successfully.',
                'data' => [
                    'orders' => $this->customerPortalService->orders($request->user()->customer),
                ],
            ]);
        }, 'Unable to retrieve orders right now.', 'Customer orders retrieval failed.');
    }

    public function showOrder(Request $request, int $cart): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $cart): JsonResponse {
            $order = $this->customerPortalService->showOrder($request->user()->customer, $cart);
            $order['return_request'] = $this->returnRequestService->customerSummary($request->user()->customer, $cart);

            return response()->json([
                'message' => 'Order retrieved successfully.',
                'data' => [
                    'order' => $order,
                ],
            ]);
        }, 'Unable to retrieve order right now.', 'Customer order retrieval failed.', translateHttpExceptions: true);
    }

    public function resendInvoice(Request $request, int $cart): JsonResponse
    {
        return $this->handleRequestFailure(fn (): JsonResponse => response()->json([
            'message' => 'The invoice is on its way.',
            'data' => ['email' => $this->customerPortalService->resendInvoice($request->user()->customer, $cart)],
        ], 202), 'Unable to send the invoice right now.', 'Customers.PortalController.resendInvoice', translateHttpExceptions: true, context: ['order_id' => $cart]);
    }

    public function createReturnRequest(Request $request, int $cart): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $cart): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'items' => ['required', 'array', 'min:1', 'max:100'],
                'items.*.product_cart_id' => ['required', 'integer', 'min:1'],
                'items.*.unit_ordinal' => ['required', 'integer', 'min:1'],
                'items.*.reason' => ['required', 'in:customer_preference,store_error,arrival_damage'],
                'items.*.note' => ['nullable', 'string', 'max:1000'],
            ]);

            return response()->json([
                'message' => 'Return request submitted successfully.',
                'data' => [
                    'request' => $this->returnRequestService->submit($request->user()->customer, $cart, $data),
                ],
            ], 201);
        }, 'Unable to submit return request right now.', 'Customer return request failed.', translateHttpExceptions: true);
    }

    public function trackOrder(Request $request, int $cart): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request, $cart): JsonResponse {
            return response()->json([
                'message' => 'Order tracking retrieved successfully.',
                'data' => [
                    'order' => $this->customerPortalService->trackOrder($request->user()->customer, $cart),
                ],
            ]);
        }, 'Unable to retrieve tracking information right now.', 'Customer order tracking failed.', translateHttpExceptions: true);
    }

    public function checkout(Request $request): JsonResponse
    {
        return $this->handleRequestFailure(function () use ($request): JsonResponse {
            $data = $this->validateApiRequest($request, [
                'first_name' => ['required', 'string', 'max:255'],
                'last_name' => ['required', 'string', 'max:255'],
                /** Required without `address_id`: a saved address supplies its own country, so this one is neither used nor checked. */
                'country' => [Rule::excludeIf($request->filled('address_id')), ...Countries::rules()],
                'street' => ['nullable', 'string', 'max:255'],
                'city' => ['nullable', 'string', 'max:255'],
                'zip_code' => ['nullable', 'string', 'max:255'],
                'phone' => ['required', 'string', 'max:255'],
                'address_id' => ['nullable', 'integer', 'exists:addresses,id'],
                ...self::SHIPPING_RULES,
                'payment_method' => ['required', 'string', 'in:cash_on_delivery'],
                'note' => ['nullable', 'string'],
                'price_review_token' => ['nullable', 'string', 'size:64'],
            ], Countries::messages($request));
            // The language the customer is reading the site in; the order's emails use it.
            $data['language'] = $request->getPreferredLanguage(['ar', 'en']);

            try {
                $order = $this->customerPortalService->checkout($request->user()->customer, $data);
            } catch (StockUnavailableException $exception) {
                return response()->json([
                    'code' => 'insufficient_stock',
                    'message' => 'The requested quantity is unavailable for some products.',
                    'data' => [
                        'unavailable_items' => array_map(static fn (array $item): array => [
                            'product_id' => $item['product_id'],
                            'name' => $item['name'],
                        ], $exception->items),
                    ],
                ], 409);
            }

            return response()->json([
                'message' => 'Order placed successfully.',
                'data' => [
                    'order' => $order,
                ],
            ], 201);
        }, 'Unable to place order right now.', 'Customer checkout failed.', translateHttpExceptions: true);
    }
}
