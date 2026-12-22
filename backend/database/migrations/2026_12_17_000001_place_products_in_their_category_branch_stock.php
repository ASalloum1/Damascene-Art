<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * #321 (ADR 0043): a location's products are those with a balance row there, so
 * every product gets a row at its category's old branch before categories stop
 * placing products. A product with no row anywhere moves its legacy amount into
 * that row once; its branch becomes an online source showing it, so it stays
 * buyable online. A warehouse product waits for an allowance, which is not granted.
 * Running it again changes nothing.
 */
return new class extends Migration
{
    public function up(): void
    {
        $now = now();

        DB::transaction(function () use ($now): void {
            $placements = DB::table('products')
                ->join('categories', 'categories.id', '=', 'products.category_id')
                ->join('stores', 'stores.id', '=', 'categories.store_id')
                ->whereNotExists(fn ($query) => $query->selectRaw('1')
                    ->from('store_stock_balances')
                    ->whereColumn('store_stock_balances.product_id', 'products.id')
                    ->whereColumn('store_stock_balances.store_id', 'categories.store_id'))
                ->orderBy('products.id')
                ->get(['products.id as product_id', 'products.amount', 'categories.store_id', 'stores.kind']);

            foreach ($placements as $placement) {
                $hasStock = DB::table('store_stock_balances')->where('product_id', $placement->product_id)->exists();
                $moved = $hasStock ? 0 : max(0, (int) $placement->amount);

                DB::table('store_stock_balances')->insert([
                    'product_id' => $placement->product_id,
                    'store_id' => $placement->store_id,
                    'quantity' => $moved,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);

                if ($hasStock) {
                    continue;
                }

                DB::table('products')->where('id', $placement->product_id)->update(['amount' => 0]);

                if ($placement->kind !== 'physical') {
                    continue;
                }

                $this->upsert('online_source_preferences', ['store_id' => $placement->store_id], ['enabled' => true], $now);
                $this->upsert(
                    'online_product_source_preferences',
                    ['product_id' => $placement->product_id, 'store_id' => $placement->store_id],
                    ['visible' => true],
                    $now,
                );
            }
        });
    }

    /**
     * Moved stock cannot be told apart from later stock, so the data stays.
     */
    public function down(): void {}

    /**
     * @param  array<string, int>  $keys
     * @param  array<string, bool>  $values
     */
    private function upsert(string $table, array $keys, array $values, $now): void
    {
        if (DB::table($table)->where($keys)->exists()) {
            DB::table($table)->where($keys)->update([...$values, 'updated_at' => $now]);

            return;
        }

        DB::table($table)->insert([...$keys, ...$values, 'created_at' => $now, 'updated_at' => $now]);
    }
};
