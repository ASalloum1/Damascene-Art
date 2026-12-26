<?php

namespace Database\Seeders;

use App\Models\Customer;
use Database\Seeders\Concerns\MakesRestorations;
use Illuminate\Database\Seeder;

/**
 * Finished restorations of customer1@example.com that nobody sent to the store yet (#415): the Admin's tests
 * send one each (tests/support/restorationRequests.ts) and follow the request. An attempt can be sent once,
 * so there is one more of each sort than the tests need together.
 */
class E2ERestorationsSeeder extends Seeder
{
    use MakesRestorations;

    public function run(): void
    {
        $customer = Customer::query()->whereRelation('user', 'email', 'customer1@example.com')->firstOrFail();
        foreach ([true, true, true, true, false, false, false] as $withProposal) {
            $this->makeRestoration($customer, $withProposal);
        }
    }
}
