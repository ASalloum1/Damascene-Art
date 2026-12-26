<?php

namespace Database\Seeders;

use App\Models\Customer;
use App\Models\SpecialOrder;
use App\Models\User;
use App\Services\admins\SpecialRequestQuoteService;
use App\Services\admins\SpecialRequestStageService;
use App\Services\restorations\RestorationRequestService;
use Database\Seeders\Concerns\MakesRestorations;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Restoration requests in every state for the owner's choice between the four options of #415: with three
 * pictures, without a proposal, a photo and words only, without a note, an upright photo, and further along
 * the board and the log. The Admin E2E stack runs it only when OWNER_PREVIEW_SEED=1
 * (frontend/Admin-panel/scripts/e2e-stack.js), and it refuses to run in production.
 */
class OwnerPreviewRestorationsSeeder extends Seeder
{
    use MakesRestorations;

    public function run(RestorationRequestService $requests, SpecialRequestQuoteService $quotes, SpecialRequestStageService $stages): void
    {
        if (app()->isProduction()) {
            throw new RuntimeException('OwnerPreviewRestorationsSeeder: example requests never go to production.');
        }
        $admin = User::query()->where('type', 'admin')->firstOrFail();
        [$first, $second, $third] = Customer::query()->with('user')
            ->whereRelation('user', 'email', 'like', 'customer_@example.com')->orderBy('id')->take(3)->get()->all();
        $send = fn (Customer $customer, bool $withProposal, ?string $note, int $width = 1200, int $height = 900): SpecialOrder => $requests
            ->sendRestoration($customer, $this->makeRestoration($customer, $withProposal, $width, $height)->id, $note);

        // Oldest first: the ones the owner opens come last, so they head the board.
        $delivered = $send($second, true, 'أريد إعادة النجوم الناقصة بالألوان نفسها.');
        $stages->accept($delivered, 210, $admin);
        $stages->advance($delivered, 'shipped', $admin);
        $stages->advance($delivered, 'completed', $admin, 210);
        $stages->reject($send($third, false, 'هل يمكن إصلاحها رغم أن الجزء الناقص كبير؟'), 'الخشب نفسه تالف، ولا يحتمل تطعيماً جديداً.', $admin);
        $stages->accept($send($third, true, 'سقطت القطعة منذ سنة، وما زلت أحتفظ ببعض الصدف.'), 160, $admin);
        $quotes->send($send($first, true, null), 185.50, null, $admin);

        $send($second, true, 'The lid lost its corner in a fall. Please keep the original shell wherever you can.', 900, 1200);
        $requests->sendPhoto($second, (string) Str::uuid(), $this->brokenBoxPhoto(), 'سقطت العلبة من الرفّ وانكسرت الزاوية العليا اليمنى من الغطاء، وضاعت ثلاث نجوم من التطعيم. لا أعرف كيف أحدّد المكان على الصورة.');
        $send($first, false, 'الجزء الناقص قرب القفل. أحتاجها قبل العيد إن أمكن.');
        $send($first, true, 'هذه علبة جدّتي، وأريد أن تعود كما كانت: النجوم الثلاث الناقصة، ثم تلميع الغطاء كلّه إن كان ذلك لا يؤذي الصدف القديم.');
    }
}
