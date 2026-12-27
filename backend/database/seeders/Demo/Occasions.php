<?php

namespace Database\Seeders\Demo;

use App\Models\Cart;
use Carbon\CarbonImmutable;
use Closure;

/**
 * What happens to the orders by chance, for the parts of the story that need an order it happened to: who
 * writes that a parcel is late is a customer whose parcel is on its way.
 */
final class Occasions
{
    /** The courier has the parcel, and the customer will take it and keep it. */
    public const SHIPPED = 'shipped';

    /** The customer has the parcel and keeps what is in it. */
    public const DELIVERED = 'delivered';

    /** A piece arrived broken, and the customer will bring it to a branch. */
    public const BROKEN = 'broken';

    /** The customer has asked on the website to return a piece they do not like, and will bring it to a branch. */
    public const RETURN_ASKED = 'return asked';

    /** The branch took such a piece back and paid. */
    public const REFUNDED = 'refunded';

    /** @var array<string, list<array{CarbonImmutable, Closure(Cart, CarbonImmutable): bool}>> */
    private array $waiting = [];

    /**
     * @param  Closure(Cart, CarbonImmutable): bool  $takes  gets the order and the moment of what comes next, and says whether they fit
     */
    public function await(string $occasion, CarbonImmutable $from, Closure $takes): void
    {
        $this->waiting[$occasion][] = [$from, $takes];
    }

    /** @param CarbonImmutable $next when the parcel arrives or the customer comes to the branch, and now when nothing follows */
    public function tell(string $occasion, Cart $order, CarbonImmutable $next): void
    {
        foreach ($this->waiting[$occasion] ?? [] as $number => [$from, $takes]) {
            if ($from <= CarbonImmutable::now() && $takes($order, $next)) {
                unset($this->waiting[$occasion][$number]);

                return;
            }
        }
    }
}
