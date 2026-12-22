<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * #328 (ADR 0043): the old model needed one category per branch, so the same
 * Arabic name could exist several times. Each such group merges into its oldest
 * category (lowest id): the others' products move to it, then the others are
 * deleted. Runs after #321 placed every product in its old category branch.
 *
 * So that no product leaves the online store, the kept category stays on when any
 * copy was on, and takes a missing English name from the oldest copy that has one,
 * unless another category already uses that English name.
 *
 * Afterwards the Arabic name is unique in the database, as the Admin form already
 * requires. The English name gets no index: it is optional, the merge does not
 * deduplicate it, and real data may share one across different Arabic names, which
 * would stop this migration. The form's validation keeps new English names unique.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function (): void {
            $names = DB::table('categories')
                ->select('name')
                ->groupBy('name')
                ->havingRaw('count(*) > 1')
                ->pluck('name');

            foreach ($names as $name) {
                $this->mergeGroup($name);
            }

            // Close the gaps in the saved order, as deleting a category does.
            $ids = DB::table('categories')->orderBy('position')->orderBy('id')->pluck('id');
            foreach ($ids as $index => $id) {
                DB::table('categories')->where('id', $id)->update(['position' => $index + 1]);
            }
        });

        Schema::table('categories', function (Blueprint $table): void {
            $table->unique('name');
        });
    }

    /**
     * Merged categories cannot be told apart again, so only the index goes.
     */
    public function down(): void
    {
        Schema::table('categories', function (Blueprint $table): void {
            $table->dropUnique(['name']);
        });
    }

    private function mergeGroup(string $name): void
    {
        $members = DB::table('categories')->where('name', $name)->orderBy('id')->get(['id', 'name_en', 'is_active']);
        $kept = $members->first();
        $others = $members->slice(1);
        $otherIds = $others->pluck('id')->all();
        $now = now();

        DB::table('products')->whereIn('category_id', $otherIds)->update(['category_id' => $kept->id, 'updated_at' => $now]);
        DB::table('categories')->whereIn('id', $otherIds)->delete();

        $changes = [];
        if (! $kept->is_active && $others->contains(fn (object $member): bool => (bool) $member->is_active)) {
            $changes['is_active'] = true;
        }
        if ($kept->name_en === null || trim($kept->name_en) === '') {
            $nameEn = $others->pluck('name_en')->first(fn (?string $value): bool => $value !== null && trim($value) !== '');
            if ($nameEn !== null && ! DB::table('categories')->where('name_en', $nameEn)->exists()) {
                $changes['name_en'] = $nameEn;
            }
        }
        if ($changes !== []) {
            DB::table('categories')->where('id', $kept->id)->update([...$changes, 'updated_at' => $now]);
        }
    }
};
