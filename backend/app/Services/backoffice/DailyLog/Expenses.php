<?php

namespace App\Services\backoffice\DailyLog;

use App\Models\StoreExpense;
use App\Support\ApiPresenter;

final class Expenses
{
    public function entries(DailyLogScope $scope): array
    {
        $rows = [];
        foreach ($scope->atStore(StoreExpense::query(), 'paid_at')->with('recordedBy')->get() as $expense) {
            $rows[] = [
                'id' => 'expense:'.$expense->id, 'type' => 'expense', 'store_id' => $expense->store_id,
                'occurred_at' => $expense->paid_at->toIso8601String(),
                'reference' => 'M-'.str_pad((string) $expense->id, 6, '0', STR_PAD_LEFT),
                'description' => $expense->description, 'category' => $expense->category,
                'amount' => $expense->amount,
                'actor' => ApiPresenter::fullName($expense->recordedBy?->first_name, $expense->recordedBy?->last_name),
            ];
        }

        return $rows;
    }
}
