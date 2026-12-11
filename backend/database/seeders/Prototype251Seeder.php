<?php

namespace Database\Seeders;

use App\Models\Cart;
use App\Models\Customer;
use App\Models\RateFeedback;
use App\Models\SpecialOrder;
use App\Models\User;
use App\Services\messaging\SupportConversationService;
use Illuminate\Database\Seeder;
use Illuminate\Http\UploadedFile;

/**
 * PROTOTYPE ONLY (#251, branch prototype/251-contact-reviews): data for the «تواصل معنا»
 * and «آراء زبائننا» variants. It adds published store ratings with text from extra demo
 * customers (mixed stars and lengths, each on a delivered order) and gives
 * customer1@example.com support conversations: open with an unread «فريق الدعم» reply,
 * linked to an order, with a photo, and closed. The prototype run command and the capture
 * run call it after the usual seeders when PROTOTYPE_251_SEED=1; nothing else does.
 * Remove it with the prototype.
 */
class Prototype251Seeder extends Seeder
{
    public function run(SupportConversationService $support): void
    {
        // Seeding needs no live delivery; the service already tolerates a failed broadcast.
        config(['broadcasting.default' => 'log']);

        $this->seedStoreRatings();
        $this->seedSupportConversations($support);
    }

    private function seedStoreRatings(): void
    {
        $ratings = [
            ['Hala', 'Nasser', 5, 'وصلت طاولة الموزاييك أجمل مما في الصور، والتغليف كان متقناً جداً. شكراً لفريق المتجر على المتابعة حتى التسليم.', 2],
            ['Yousef', 'Haddad', 3, 'المنتج جميل لكن التوصيل تأخر يومين عن الموعد.', 5],
            ['Nour', 'Ibrahim', 4, 'The inlay work is beautiful and the box arrived safely. Delivery to Aleppo took a little longer than expected.', 8],
            ['Sami', 'Mansour', 2, 'كان في المرآة خدش صغير، وتواصلت مع الدعم فاستبدلوها خلال أسبوع.', 11],
            ['Dana', 'Khoury', 5, 'خدمة ممتازة.', 14],
            ['Karim', 'Saleh', 4, 'اشتريت صندوقاً صدفياً هدية، وأعجب الجميع بدقة النقش. أتمنى أن تضيفوا قياسات أكثر.', 19],
            ['Maya', 'Aziz', 1, 'Wrong colour on the first delivery. Support fixed it, but it took three messages.', 24],
        ];

        foreach ($ratings as $index => [$first, $last, $stars, $text, $daysAgo]) {
            $user = User::query()->updateOrCreate(
                ['email' => sprintf('prototype251.rater%d@example.com', $index + 1)],
                ['first_name' => $first, 'last_name' => $last, 'phone' => sprintf('09990251%02d', $index + 1), 'password' => 'password123', 'address' => 'Damascus, Syria', 'type' => 'customers'],
            );
            $customer = Customer::query()->firstOrCreate(['user_id' => $user->id]);
            $submittedAt = now()->subDays($daysAgo);

            $cart = Cart::query()->create([
                'customer_id' => $customer->id,
                'status' => 'completed',
                'order_number' => sprintf('PROTO-251-R%02d', $index + 1),
                'payment_method' => 'cash_on_delivery',
                'placed_at' => $submittedAt->copy()->subDays(6),
                'shipped_at' => $submittedAt->copy()->subDays(4),
                'total_price_before_coupon' => 120,
                'total_price_after_coupon' => 120,
            ]);

            RateFeedback::query()->create([
                'customer_id' => $customer->id,
                'cart_id' => $cart->id,
                'rate' => $stars,
                'feedback' => $text,
                'status' => 'published',
                'submitted_at' => $submittedAt,
                'moderated_at' => $submittedAt->copy()->addHours(5),
            ]);
        }
    }

    /** A plain wood-toned stand-in photo with a light diagonal mark; null without GD. */
    private function standInPhoto(): ?UploadedFile
    {
        if (! function_exists('imagecreatetruecolor')) {
            return null;
        }
        $image = imagecreatetruecolor(900, 675);
        for ($y = 0; $y < 675; $y++) {
            $shade = 92 + (int) (18 * sin($y / 23));
            imageline($image, 0, $y, 899, $y, imagecolorallocate($image, $shade + 40, $shade, $shade - 40));
        }
        imagesetthickness($image, 5);
        imageline($image, 260, 420, 640, 250, imagecolorallocate($image, 236, 222, 196));
        $path = tempnam(sys_get_temp_dir(), 'proto251').'.jpg';
        imagejpeg($image, $path, 85);

        return new UploadedFile($path, 'scratch.jpg', 'image/jpeg', null, true);
    }

    private function seedSupportConversations(SupportConversationService $support): void
    {
        $customerUser = User::query()->where('email', 'customer1@example.com')->firstOrFail();
        $customer = Customer::query()->where('user_id', $customerUser->id)->firstOrFail();
        $admin = User::query()->where('email', 'admin@example.com')->firstOrFail();

        SpecialOrder::query()->firstOrCreate(
            ['customer_id' => $customer->id, 'category' => 'Mosaic table'],
            ['description' => 'A round mosaic table, 80 cm, with a mother-of-pearl rim.', 'pudget' => 450],
        );

        $order = Cart::query()->where('customer_id', $customer->id)->whereNotNull('status')
            ->where('status', '!=', 'in-progres')->latest('id')->first();

        // 1. Closed general question, answered by the support team.
        $closed = $support->createFromCustomer($customerUser, [
            'subject' => 'هل تشحنون إلى عمّان؟',
            'message' => 'مرحباً، أريد أن أعرف إن كان الشحن متاحاً إلى الأردن وكم يستغرق.',
        ]);
        $closedId = (int) $closed['conversation']['id'];
        $support->sendMessageByStaff($admin, $closedId, 'أهلاً بك. الشحن إلى الأردن متاح حالياً عبر الشحن السريع فقط، ويصل خلال 5 إلى 7 أيام عمل.', null);
        $support->sendMessageByStaff($admin, $closedId, 'نغلق المحادثة الآن، ويمكنك الرد هنا في أي وقت لإعادة فتحها.', null);
        $support->updateStatus($admin, $closedId, 'closed');

        // 2. Open, linked to an order, with a photo from the customer and an unread reply.
        $photo = $this->standInPhoto();
        $linked = $support->createFromCustomer($customerUser, [
            'subject' => 'خدش على حافة الصندوق',
            'message' => 'وصل الصندوق اليوم وعلى حافته خدش صغير، أرفقت صورة له.',
            'linked_type' => $order ? 'order' : null,
            'linked_id' => $order?->id,
        ], $photo);
        $linkedId = (int) $linked['conversation']['id'];
        $support->sendMessageByStaff($admin, $linkedId, 'نأسف لذلك. وصلتنا الصورة، وسنرسل لك بديلاً خلال ثلاثة أيام عمل دون أي تكلفة.', null);

        // 3. Open and waiting for the team (no reply yet).
        $support->createFromCustomer($customerUser, [
            'subject' => 'Custom size for a mirror frame',
            'message' => 'Can the arabesque mirror frame be made at 60 × 90 cm?',
        ]);
    }
}
