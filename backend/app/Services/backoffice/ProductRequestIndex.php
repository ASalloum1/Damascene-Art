<?php

namespace App\Services\backoffice;

use App\Models\Product;
use App\Models\Store;
use App\Models\User;
use App\Services\search\SearchText;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Which product requests stand on a page of the whole list (#404). It reads a few columns of every request, because the
 * search, the counts and the order need them all; what a row shows is loaded for the rows of the page only.
 */
class ProductRequestIndex
{
    /**
     * @param  array<string, mixed>  $filters  `page`, `per_page`, `type`, `q` and `sort`
     * @return array{page: int, per_page: int, total: int, counts: array<string, int>, rows: list<array{request_id: int|string, line_id: int|null}>}
     */
    public function page(array $filters, ?Store $store, bool $includeRestock, ?User $requester): array
    {
        $requests = $this->lines($store, $includeRestock, $requester)->groupBy('request_id');
        $counts = ['all' => $requests->count()];
        foreach (['restock', 'addition', 'modification'] as $type) {
            $counts[$type] = $requests->filter(fn (Collection $lines): bool => $lines[0]->type === $type)->count();
        }

        $type = $filters['type'] ?? null;
        $words = SearchText::fold((string) ($filters['q'] ?? ''));
        $byProduct = ($filters['sort'] ?? null) === 'name';
        // By name, one row for each product that is asked for, so what two places ask for stands together.
        $found = $requests->filter(fn (Collection $lines): bool => ! $type || $lines[0]->type === $type)
            ->when($byProduct, fn (Collection $some): Collection => $some->flatten(1)->map(fn (object $line): Collection => collect([$line])))
            ->filter(fn (Collection $lines): bool => $this->holds($lines, $words))
            ->map(fn (Collection $lines): object => $lines[0]);

        $rows = match ($filters['sort'] ?? 'newest') {
            'name' => $found->sortBy([fn (object $a, object $b): int => [$a->title, $b->created_at, $b->id] <=> [$b->title, $a->created_at, $a->id]]),
            'oldest' => $found->sortBy([['created_at', 'asc'], ['parent_id', 'asc']]),
            default => $found->sortBy([['created_at', 'desc'], ['parent_id', 'desc']]),
        };
        $perPage = (int) ($filters['per_page'] ?? 25);
        $page = (int) $filters['page'];

        return [
            'page' => $page,
            'per_page' => $perPage,
            'total' => $rows->count(),
            'counts' => $counts,
            'rows' => $rows->forPage($page, $perPage)->map(fn (object $line): array => [
                'request_id' => $line->request_id,
                'line_id' => $byProduct && $line->type === 'restock' ? (int) $line->id : null,
            ])->values()->all(),
        ];
    }

    /** @return Collection<int, object> one for each product that was asked for, in the order they were written */
    private function lines(?Store $store, bool $includeRestock, ?User $requester): Collection
    {
        return DB::table('product_requests as line')
            ->leftJoin('restock_requests as parent', 'parent.id', '=', 'line.restock_request_id')
            ->leftJoin('stores as store', 'store.id', '=', 'line.store_id')
            ->leftJoin('products as product', 'product.id', '=', 'line.product_id')
            ->leftJoin('products as resolved', 'resolved.id', '=', 'line.resolved_product_id')
            ->when($store, fn ($query) => $query->where('line.store_id', $store->id))
            ->when($requester, fn ($query) => $query->where('line.requester_id', $requester->id))
            ->when(! $includeRestock, fn ($query) => $query->whereNull('line.restock_request_id'))
            ->orderBy('line.id')
            ->get([
                'line.id', 'line.type', 'line.restock_request_id', 'line.requester_name', 'store.name as store_name',
                'line.product_id', 'product.name as product_name', 'line.resolved_product_id', 'resolved.name as resolved_name',
                'line.proposal->name as proposal_name', DB::raw('coalesce(parent.created_at, line.created_at) as created_at'),
            ])
            ->each(function (object $line): void {
                $restock = $line->restock_request_id !== null;
                $line->parent_id = (int) ($line->restock_request_id ?? $line->id);
                $line->request_id = $restock ? 'restock-'.$line->parent_id : $line->parent_id;
                $line->number = ($restock ? 'RR-' : 'PR-').str_pad((string) $line->parent_id, 6, '0', STR_PAD_LEFT);
                $names = $line->type === 'addition'
                    ? [$line->proposal_name, $line->product_name, $line->resolved_name]
                    : [$line->product_name, $line->resolved_name, $line->proposal_name];
                $line->title = implode(' ', SearchText::fold((string) collect($names)->first(fn (?string $name): bool => filled($name))));
            });
    }

    /**
     * Every typed word stands somewhere in the number, the names and the codes of the request, or in who asked.
     *
     * @param  Collection<int, object>  $lines
     * @param  list<string>  $words
     */
    private function holds(Collection $lines, array $words): bool
    {
        if ($words === []) {
            return true;
        }

        $texts = [$lines[0]->number, $lines[0]->store_name, $lines[0]->requester_name];
        foreach ($lines as $line) {
            array_push($texts, $line->product_name, $line->resolved_name, $line->proposal_name);
            foreach (array_filter([$line->product_id, $line->resolved_product_id]) as $product) {
                $texts[] = Product::qrCodeForId((int) $product);
            }
        }
        $saved = implode(' ', SearchText::fold(implode(' ', array_filter($texts))));

        return array_all($words, fn (string $word): bool => str_contains($saved, $word));
    }
}
