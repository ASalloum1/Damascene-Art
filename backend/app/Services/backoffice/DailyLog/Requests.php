<?php

namespace App\Services\backoffice\DailyLog;

use App\Models\SpecialOrder;
use App\Support\BusinessDay;
use App\Support\SpecialOrderStatus;

final class Requests
{
    /**
     * @scramble-return list<array{
     *     id: string, type: 'wholesale'|'custom', store_id: null, occurred_at: string, reference: string, status: string,
     *     description: string|null, lines: list<array{name: string|null, quantity: int}>,
     * }>
     */
    public function entries(BusinessDay $day): array
    {
        $rows = [];
        $requests = SpecialOrder::with('lines')
            ->where('created_at', '>=', $day->startUtc())
            ->where('created_at', '<', $day->endUtc())
            ->get();
        foreach ($requests as $request) {
            $type = $request->kind();
            $description = $request->isRestoration() ? $request->notes : $request->description ?? $request->organization_name ?? $request->category;
            $details = $description === null ? [] : [$description];
            $lines = [];
            foreach ($request->lines as $line) {
                $lines[] = ['name' => $line->product_name ?? $line->description, 'quantity' => $line->quantity];
                // Free-form lines already show their description as the name. Keep catalog
                // customization instructions searchable alongside the saved product name.
                if ($line->product_name !== null && $line->description !== null) {
                    $details[] = "{$line->product_name} ({$line->description})";
                }
            }
            $rows[] = [
                'id' => $type.':'.$request->id, 'type' => $type, 'store_id' => null,
                'occurred_at' => $request->created_at->toIso8601String(),
                'reference' => '#'.$request->id, 'status' => SpecialOrderStatus::normalize($request->status),
                'description' => $details ? implode(' · ', $details) : null,
                'lines' => $lines,
            ];
        }

        return $rows;
    }
}
