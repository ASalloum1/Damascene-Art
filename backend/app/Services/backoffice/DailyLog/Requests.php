<?php

namespace App\Services\backoffice\DailyLog;

use App\Models\SpecialOrder;
use App\Support\BusinessDay;

final class Requests
{
    public function entries(BusinessDay $day): array
    {
        $rows = [];
        $requests = SpecialOrder::with('lines')->where('created_at', '>=', $day->startUtc())->where('created_at', '<', $day->endUtc())->get();
        foreach ($requests as $request) {
            $type = $request->isWholesale() ? 'wholesale' : 'custom';
            $rows[] = [
                'id' => $type.':'.$request->id, 'type' => $type, 'store_id' => null,
                'occurred_at' => $request->created_at->toIso8601String(),
                'reference' => '#'.$request->id, 'status' => $request->status,
                'description' => $request->description ?? $request->organization_name,
                'lines' => $request->lines->map(fn ($line) => [
                    'name' => $line->product_name ?: $line->description, 'quantity' => $line->quantity,
                ])->all(),
            ];
        }

        return $rows;
    }
}
