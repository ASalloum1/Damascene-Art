<?php

namespace App\Support;

use App\Models\Store;

class BranchMapPrototype
{
    public static function enabled(): bool
    {
        return app()->environment('local') && env('BRANCH_MAP_PREVIEW') === '1';
    }

    public static function rules(): array
    {
        if (! self::enabled()) {
            return [];
        }

        return [
            'visit' => ['required', 'array:lat,lng,opens,closes,off,name_en,address_en,description_en'],
            'visit.lat' => ['nullable', 'required_with:visit.lng', 'numeric', 'between:-90,90'],
            'visit.lng' => ['nullable', 'required_with:visit.lat', 'numeric', 'between:-180,180'],
            'visit.opens' => ['required', 'date_format:H:i'],
            'visit.closes' => ['required', 'date_format:H:i', 'after:visit.opens'],
            'visit.off' => ['present', 'array', 'max:6'],
            'visit.off.*' => ['integer', 'between:0,6', 'distinct'],
            'visit.name_en' => ['nullable', 'string', 'max:255'],
            'visit.address_en' => ['nullable', 'string'],
            'visit.description_en' => ['nullable', 'string'],
        ];
    }

    public function index(): array
    {
        $now = now(config('app.site_timezone'));
        $time = $now->format('H:i');
        $branches = [];
        foreach (Store::where('kind', 'physical')->whereNotNull('visit')->orderBy('id')->get() as $store) {
            $visit = json_decode($store->visit, true);
            if (! isset($visit['lat'], $visit['lng']) || ApiPresenter::normalizeStoreStatus($store->status) !== 'active') {
                continue;
            }
            $branches[] = [
                ...$store->only('id', 'name', 'address', 'description', 'phone'),
                ...$visit,
                'open' => ! in_array($now->dayOfWeek, $visit['off']) && $time >= $visit['opens'] && $time < $visit['closes'],
            ];
        }

        return ['branches' => $branches];
    }
}
