<?php

namespace App\Services\customers;

use App\Models\Customer;
use App\Models\Product;
use App\Models\SpecialOrder;
use App\Services\shared\NotificationService;
use App\Support\SpecialOrderPresenter;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class SpecialOrderService
{
    public function __construct(
        private readonly NotificationService $notificationService,
    ) {}

    /**
     * A wholesale request also carries `organization{name,type}`, `contact{phone}`,
     * `delivery{city,date?}`, and optionally `budget_basis` and `customizations` (#259).
     *
     * @param  array{type: string, lines: array<int, array{product_id?: int|null, quantity: int|string, description?: string|null}>, budget?: int|float|string|null, photo?: UploadedFile|null, budget_basis?: string|null, organization?: array{name: string, type: string}, contact?: array{phone: string}, delivery?: array{city: string, date?: string|null}, customizations?: array<int, string>|null, notes?: string|null}  $data
     */
    public function store(Customer $customer, array $data): SpecialOrder
    {
        $photoPath = null;
        if (($data['photo'] ?? null) instanceof UploadedFile) {
            $photoPath = $data['photo']->store('special-orders', 'public');
        }

        try {
            $specialOrder = DB::transaction(function () use ($customer, $data, $photoPath): SpecialOrder {
                $specialOrder = SpecialOrder::query()->create([
                    'customer_id' => $customer->id,
                    'type' => $data['type'],
                    'pudget' => $data['budget'] ?? null,
                    'photo' => $photoPath,
                    'status' => 'new',
                    'is_read' => false,
                    ...$this->wholesaleFields($data),
                ]);

                $productNames = Product::query()
                    ->whereKey(array_filter(array_column($data['lines'], 'product_id')))
                    ->pluck('name', 'id');

                foreach (array_values($data['lines']) as $index => $line) {
                    $productId = $line['product_id'] ?? null;
                    $description = trim((string) ($line['description'] ?? ''));
                    $specialOrder->lines()->create([
                        'position' => $index + 1,
                        'product_id' => $productId,
                        'product_name' => $productId ? $productNames->get($productId) : null,
                        'quantity' => (int) $line['quantity'],
                        'description' => $description !== '' ? $description : null,
                    ]);
                }

                return $specialOrder;
            });
        } catch (Throwable $exception) {
            if ($photoPath) {
                Storage::disk('public')->delete($photoPath);
            }
            throw $exception;
        }

        $this->notificationService->notifyNewSpecialOrder($specialOrder);

        return $specialOrder->load(SpecialOrderPresenter::RELATIONS);
    }

    /**
     * The wholesale columns; none for a custom order. The basis is kept only with a budget.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function wholesaleFields(array $data): array
    {
        if ($data['type'] !== SpecialOrder::TYPE_WHOLESALE) {
            return [];
        }
        $hasBudget = ($data['budget'] ?? null) !== null;

        return [
            'organization_name' => trim($data['organization']['name']),
            'organization_type' => $data['organization']['type'],
            'contact_phone' => trim($data['contact']['phone']),
            'delivery_city' => trim($data['delivery']['city']),
            'delivery_date' => $data['delivery']['date'] ?? null,
            'budget_basis' => $hasBudget ? ($data['budget_basis'] ?? 'total') : null,
            'customizations' => array_values($data['customizations'] ?? []),
            // Present only with «أخرى» (StoreSpecialOrderRequest::otherNoteRules).
            'notes' => isset($data['notes']) ? trim($data['notes']) : null,
        ];
    }

    /**
     * The customer's own custom orders and wholesale requests, newest first («طلباتي», #261).
     *
     * @return Collection<int, SpecialOrder>
     */
    public function listFor(Customer $customer): Collection
    {
        return $this->ownedBy($customer)->latest()->latest('id')->get();
    }

    /** One of the customer's own requests; another customer's reads as missing (404). */
    public function findFor(Customer $customer, int $id): SpecialOrder
    {
        $order = $this->ownedBy($customer)->whereKey($id)->first();
        if (! $order) {
            throw new HttpException(404, 'Special order not found for your account.');
        }

        return $order;
    }

    private function ownedBy(Customer $customer)
    {
        return SpecialOrder::query()
            ->where('customer_id', $customer->id)
            ->with(SpecialOrderPresenter::RELATIONS);
    }
}
