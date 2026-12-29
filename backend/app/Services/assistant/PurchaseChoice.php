<?php

namespace App\Services\assistant;

use App\Models\Cart;
use App\Models\ProductCart;
use App\Services\search\SearchText;
use Illuminate\Support\Collection;

/** The model may suggest a kind of product. It never breaks a tie between purchases (#199). */
final class PurchaseChoice
{
    private const PRODUCTS = ['damaged', 'wrong', 'missing'];

    public const TOPICS = [...self::PRODUCTS, 'late', 'cancel', 'change', 'refund'];

    public function __construct(private readonly CustomerOrders $orders) {}

    /** @return Collection<int, Purchase> */
    private function eligible(Question $question, string $topic): Collection
    {
        if (! $question->customer || ! in_array('orders', config('services.chatbot.agents'), true)) {
            return collect();
        }
        if (! in_array($topic, self::PRODUCTS, true)) {
            $stages = $topic === 'refund' ? [] : ['new', 'processing', 'shipped'];

            return $this->orders->latest($question, $stages)->map(fn (Cart $order) => new Purchase($order));
        }

        return $this->orders->latest($question, ['completed'])->flatMap(fn (Cart $order) => $order->productCarts
            ->filter(fn (ProductCart $line) => $line->count > $line->returnAcceptances->count())
            ->sortBy('id')->map(fn (ProductCart $line) => new Purchase($order, $line))->values());
    }

    /** @return list<Purchase> */
    public function forMessage(Question $question, string $topic, string $language): array
    {
        $rows = $this->eligible($question, $topic);
        $identified = $rows->filter(fn (Purchase $row) => $row->namedIn($question->message));
        if ($identified->isEmpty() && preg_match('/\bORD-\d+-\d+\b/i', $question->message)) {
            return [];
        }
        if ($identified->isNotEmpty()) {
            $rows = $identified->values();
        }
        if ($rows->count() <= 1) {
            return $rows->all();
        }
        $named = self::named($rows, $question->message);
        if ($named->isNotEmpty()) {
            $rows = $named->values();
        }
        $last = array_last($question->history);
        if (($last['role'] ?? null) === 'assistant' && $rows->count() > 1 && $identified->isEmpty()) {
            $orders = array_values($last['orders'] ?? []);
            $products = isset($last['picture']['product']) ? [$last['picture']['product']] : array_values($last['products'] ?? []);
            $previous = $rows->filter(fn (Purchase $row) => (count($orders) === 1 && $row->order->id === $orders[0]
                && (! $row->line || ! isset($last['line_id']) || $row->line->id === $last['line_id']))
                || (count($products) === 1 && $row->line?->product_id === $products[0]));
            if ($previous->isNotEmpty()) {
                $rows = $previous->values();
            }
        }
        if ($rows->count() > 1 && $rows->first()->line && $named->isEmpty()) {
            $picks = $this->orders->matchingItems($question, $rows, $language);
            $categories = $rows->only($picks)->map(fn (Purchase $row) => $row->category())->unique();
            // Include the other purchases of each proposed kind, even when the model named only the latest.
            if ($categories->isNotEmpty() && ! $categories->containsStrict(null)) {
                $sameKind = $rows->filter(fn (Purchase $row) => $categories->containsStrict($row->category()));
                if ($sameKind->count() > 1 || ! $rows->contains(fn (Purchase $row) => $row->category() === null)) {
                    $rows = $sameKind;
                }
            }
        }

        return $rows->take(CustomerOrders::MOST_KNOWN)->values()->all();
    }

    /** @param Collection<int, Purchase> $rows */
    private static function named(Collection $rows, string $message): Collection
    {
        $names = $rows->map(fn (Purchase $row) => $row->words());
        $known = array_intersect(Purchase::terms($message), $names->flatten()->all());

        return $known === [] ? collect() : $rows->filter(fn (Purchase $row, int $i) => ! array_diff($known, $names[$i]));
    }

    /**
     * Resolve only an immediate reply. Reject the entire list if a row is stale or foreign: dropping one changes "second".
     *
     * @return array{string,string,Purchase}|null topic, original words, purchase
     */
    public function reply(Question $question): ?array
    {
        $history = $question->history;
        $last = array_pop($history);
        $before = array_pop($history);
        $choice = $last['choice'] ?? null;
        if (! $choice || ($last['role'] ?? null) !== 'assistant' || ($before['role'] ?? null) !== 'user'
            || mb_strlen($before['content']) > 500 || ! isset($choice['topic'], $choice['rows'])) {
            return null;
        }
        $available = $this->eligible($question, $choice['topic']);
        $rows = collect();
        foreach ($choice['rows'] as $ids) {
            $row = $available->first(fn (Purchase $row) => $row->order->id === $ids['order_id'] && $row->line?->id === ($ids['line_id'] ?? null));
            if (! $row || $rows->containsStrict($row)) {
                return null;
            }
            $rows->push($row);
        }
        $words = implode(' ', SearchText::fold($question->message));
        $index = match ($words) {
            '1', 'first', 'the first', 'the first one', 'اول', 'اولي', 'اولاني' => 0,
            '2', 'second', 'the second', 'the second one', 'تاني', 'تانيه', 'ثاني', 'ثانيه' => 1,
            '3', 'third', 'the third', 'the third one', 'تالت', 'تالث', 'ثالث', 'ثالثه' => 2,
            '4', 'fourth', 'the fourth', 'the fourth one', 'رابع', 'رابعه' => 3,
            '5', 'fifth', 'the fifth', 'the fifth one', 'خامس', 'خامسه' => 4,
            default => null,
        };
        $row = $rows->get($index);
        if ($index === null) {
            $matches = $rows->filter(fn (Purchase $row) => $row->namedIn($question->message, reply: true));
            if ($matches->isEmpty()) {
                $matches = self::named($rows, $words)->filter(fn (Purchase $row) => ! array_diff(SearchText::words($words), $row->words(), ['the', 'one', 'i', 'mean', 'اقصد', 'قصدي']));
            }
            $row = $matches->count() === 1 ? $matches->first() : null;
        }

        return $row ? [$choice['topic'], $before['content'], $row] : null;
    }
}
