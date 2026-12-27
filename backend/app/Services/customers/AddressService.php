<?php

namespace App\Services\customers;

use App\Models\Address;
use App\Models\Customer;
use App\Support\Countries;
use Illuminate\Database\Eloquent\Collection;

class AddressService
{
    /**
     * @return Collection<int, Address>
     */
    public function index(Customer $customer): Collection
    {
        return Address::query()
            ->where('customer_id', $customer->id)
            ->latest('id')
            ->get();
    }

    /**
     * @param  array{country: string, street: string, city: string, zip_code?: string|null}  $data
     */
    public function store(Customer $customer, array $data): Address
    {
        return Address::query()->create([
            'customer_id' => $customer->id,
            'country' => $data['country'],
            'street' => $data['street'],
            'city' => $data['city'],
            'zip_code' => Countries::postalCode($data['country'], $data['zip_code'] ?? null),
        ]);
    }

    /**
     * Changes one of the customer's own addresses. Orders keep their own copy of
     * the delivery address (shippings), so an edit never rewrites a past order.
     *
     * @param  array{country: string, street: string, city: string, zip_code?: string|null}  $data
     */
    public function update(Customer $customer, int $addressId, array $data): ?Address
    {
        $address = Address::query()
            ->whereKey($addressId)
            ->where('customer_id', $customer->id)
            ->first();

        if (! $address) {
            return null;
        }

        $address->update([
            'country' => $data['country'],
            'street' => $data['street'],
            'city' => $data['city'],
            'zip_code' => Countries::postalCode($data['country'], $data['zip_code'] ?? null),
        ]);

        return $address;
    }

    public function delete(Customer $customer, int $addressId): ?Address
    {
        $address = Address::query()
            ->whereKey($addressId)
            ->where('customer_id', $customer->id)
            ->first();

        if (! $address) {
            return null;
        }

        $addressSnapshot = $address->replicate();
        $addressSnapshot->setAttribute('id', $address->id);
        $addressSnapshot->setAttribute('customer_id', $address->customer_id);
        $addressSnapshot->setAttribute('created_at', $address->created_at);
        $addressSnapshot->setAttribute('updated_at', $address->updated_at);

        $address->delete();

        return $addressSnapshot;
    }
}
