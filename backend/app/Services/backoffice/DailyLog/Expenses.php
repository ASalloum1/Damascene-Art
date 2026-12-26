<?php

namespace App\Services\backoffice\DailyLog;

use App\Models\StoreExpense;
use App\Support\ApiPresenter;

final class Expenses
{
    /**
     * @scramble-return list<array{
     *     id: string, type: 'expense', store_id: int, occurred_at: string, reference: string,
     *     description: string|null, category: string|null, amount: string, order_number: string|null, actor: string,
     * }>
     */
    public function entries(DailyLogScope $scope): array
    {
        $rows = [];
        // Corrections update the original expense in place. Its paid_at and recorder stay unchanged.
        $expenses = $scope->atStore(StoreExpense::query()->active(), 'paid_at')
            ->with(['recordedBy:id,first_name,last_name', 'order:id,order_number,placed_at,created_at'])
            ->get(['id', 'store_id', 'cart_id', 'paid_at', 'recorded_by_user_id', 'description', 'category', 'amount']);
        foreach ($expenses as $expense) {
            $rows[] = [
                'id' => 'expense:'.$expense->id, 'type' => 'expense', 'store_id' => $expense->store_id,
                'occurred_at' => $expense->paid_at->toIso8601String(),
                'reference' => 'M-'.str_pad((string) $expense->id, 6, '0', STR_PAD_LEFT),
                'description' => $expense->description, 'category' => $expense->category,
                'amount' => $expense->amount,
                'order_number' => $expense->orderNumber(),
                'actor' => ApiPresenter::fullName($expense->recordedBy?->first_name, $expense->recordedBy?->last_name),
            ];
        }

        return $rows;
    }
}
