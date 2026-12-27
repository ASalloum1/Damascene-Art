<?php

namespace App\Http\Resources\Stores;

use App\Http\Resources\ApiResource;
use App\Models\Store;
use Carbon\CarbonInterface;
use Illuminate\Http\Request;

/**
 * A branch on the customers' map.
 *
 * @mixin Store
 */
class BranchResource extends ApiResource
{
    /** @param  CarbonInterface  $now  in the store's time zone */
    public function __construct(
        Store $store,
        private readonly CarbonInterface $now,
    ) {
        parent::__construct($store);
    }

    public function toArray(Request $request): array
    {
        $hours = $this->openingHours();
        $time = $this->now->format('H:i');

        return [
            'id' => $this->id,
            'name' => $this->name,
            'address' => $this->address,
            'description' => $this->description,
            'phone' => $this->phone,
            'landline' => $this->landline,
            'lat' => $this->lat,
            'lng' => $this->lng,
            'english_name' => $this->englishDisplay('name'),
            'english_address' => $this->englishDisplay('address'),
            'english_description' => $this->englishDisplay('description'),
            'opens' => $hours['opens'],
            'closes' => $hours['closes'],
            /** @var list<int> */
            'off' => $hours['off'],
            'open' => ! in_array($this->now->dayOfWeek, $hours['off'], true)
                && $time >= $hours['opens'] && $time < $hours['closes'],
        ];
    }
}
