<?php

namespace App\Services\assistant;

use App\Models\Cart;
use App\Models\ProductCart;
use App\Services\search\SearchText;
use App\Support\ApiPresenter;
use App\Support\BusinessDay;

/** One possible subject of a complaint. A line identifies a purchase even if the same product came twice. */
final readonly class Purchase
{
    public function __construct(public Cart $order, public ?ProductCart $line = null) {}

    public function category(): ?int
    {
        return $this->line?->product_snapshot['category_id'] ?? $this->line?->product_snapshot['category']['id'] ?? $this->line?->product?->category_id;
    }

    /** A pronoun or the fault itself is no evidence for choosing a kind. */
    public static function terms(string $message): array
    {
        $words = array_filter(SearchText::words($message), fn ($word) => mb_strlen($word) >= 3 && ! is_numeric($word));

        return array_diff($words, [
            'the', 'one', 'and', 'for', 'with', 'from', 'this', 'that', 'product', 'order', 'item', 'arrived', 'broken', 'broke', 'damaged', 'wrong', 'missing',
            'هذا', 'هذه', 'علي', 'منتج', 'طلب', 'طلبي', 'وصل', 'وصلني', 'وصلتني', 'مكسور', 'مكسوره', 'ناقص', 'غلط',
        ]);
    }

    /** @return list<string> */
    public function words(): array
    {
        $names = [];
        foreach ($this->line ? [$this->line] : $this->order->productCarts as $line) {
            $names[] = $line->soldName();
            $names[] = CustomerOrders::nameOf($line, 'en');
        }

        return SearchText::words(implode(' ', $names));
    }

    public function namedIn(string $message, bool $reply = false): bool
    {
        $number = ApiPresenter::orderNumber($this->order);
        $matches = static fn (string $text) => $reply
            ? SearchText::fold($text) === SearchText::fold($message)
            : preg_match('/\b'.preg_quote($text, '/').'\b/iu', $message) === 1;
        if (preg_match('/\bORD-\d+-\d+\b/i', $message) || $matches($number)) {
            return $matches($number);
        }
        $when = $this->line ? $this->order->completed_at : $this->order->placed_at;
        if (! $when) {
            return false;
        }
        $day = BusinessDay::containing($when)->start;
        foreach ([$day->toDateString(), $day->format('j M'), $day->format('j F'), $day->locale('ar_SY')->isoFormat('D MMMM')] as $date) {
            if ($matches($date)) {
                return true;
            }
        }

        return false;
    }

    public function subject(string $subject, string $language): string
    {
        if (! $this->line) {
            return $subject;
        }

        return mb_substr($subject.': '.CustomerOrders::nameOf($this->line, $language), 0, 255);
    }

    /** Everything the first answer needs to show the row, before the customer's list has loaded. */
    public function row(string $subject, string $language): array
    {
        $line = $this->line ?? $this->order->productCarts->first();

        return [
            'order_id' => $this->order->id,
            'line_id' => $this->line?->id,
            'subject' => $this->subject($subject, $language),
            'preview' => [
                'name' => $line ? CustomerOrders::nameOf($line, $language) : '',
                'image' => $line?->product_snapshot['image'] ?? $line?->product?->image,
                'order_number' => ApiPresenter::orderNumber($this->order),
                'status' => ApiPresenter::normalizeOrderStatus($this->order->status),
                'delivered_at' => $this->order->completed_at?->toISOString(),
            ],
        ];
    }
}
