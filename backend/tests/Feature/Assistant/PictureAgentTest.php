<?php

namespace Tests\Feature\Assistant;

use App\Models\Category;
use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\TestCase;

/**
 * The card for a picture of a product as the customer wishes it (#199). The model is played here: it says which
 * product, and what it takes the customer to have told. Code keeps only what they really wrote. Nothing here makes a
 * picture: a press of the customer does.
 */
class PictureAgentTest extends TestCase
{
    use CreatesPortalFixtures;
    use RefreshDatabase;

    private const SERVICE = 'http://chatbot.internal:18001';

    private const TRAY = 1;

    private const CARVED_TRAY = 2;

    private const VASE = 3;

    private const CUP = 40;

    private const BOWL = 41;

    private const NAME = 'صينية مثمّنة بوجه أملس';

    /** The card under an earlier answer, as the browser sends it back with what the customer chose on it. */
    private const CARD = ['kind' => 'writing', 'product' => self::TRAY, 'text' => 'محمد وسارة', 'hand' => 'naskh', 'craft' => 'shell', 'wish' => ''];

    /** @var array<string, string> what the conversation agent's model says of the picture */
    private array $says = [];

    /** @var list<array<string, mixed>> the bodies that /chat was sent */
    private array $sent = [];

    private string $language = 'ar';

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.chatbot.url' => self::SERVICE, 'services.chatbot.api_key' => 'key', 'services.chatbot.agents' => ['products', 'person', 'picture'], 'app.storefront_url' => 'https://shop.test']);
        $trays = Category::query()->create(['name' => 'صواني', 'name_en' => 'Trays', 'is_active' => true])->id;
        $vases = Category::query()->create(['name' => 'فازات', 'name_en' => 'Vases', 'is_active' => true])->id;
        $this->product(self::TRAY, $trays, self::NAME, 'Smooth octagonal tray');
        $this->product(self::CARVED_TRAY, $trays, 'صينية محفورة بأغصان', 'Carved tray');
        $this->product(self::VASE, $vases, 'فازة نحاس منقوشة', 'Copper vase');
        $cups = Category::query()->create(['name' => 'فناجين قيشاني', 'name_en' => 'Tile cups', 'is_active' => true])->id;
        $bowls = Category::query()->create(['name' => 'زبادي', 'name_en' => 'Bowls', 'is_active' => true])->id;
        $this->product(self::BOWL, $bowls, 'زبدية قيشاني بزهور', 'Bowl with flowers');
        $this->product(self::CUP, $cups, 'فنجان بصحن على شكل بجعة', 'Cup with a swan');
        $this->signInPortal($this->createCustomer()[0]);

        Http::preventStrayRequests();
        Http::fake(function (Request $request) {
            $this->assertSame(self::SERVICE.'/chat', $request->url());
            $this->sent[] = $request->data();
            $details = [...['kind' => 'writing', 'product' => '', 'text' => '', 'hand' => 'none', 'craft' => 'none', 'wish' => ''], ...$this->says];

            return Http::response(['response' => '', 'language' => $this->language, 'handover' => ['agent' => 'picture', 'also' => '', 'details' => $details]]);
        });
    }

    public function test_a_name_on_a_product_becomes_one_card_with_what_is_known_already(): void
    {
        $this->says = ['product' => self::NAME, 'text' => 'محمد وسارة'];

        $this->ask('بدي صينية هدية مكتوب عليها محمد وسارة')->assertOk()
            ->assertJsonPath('response', 'بكل سرور. كيف تريد الاسم؟')
            ->assertJsonPath('picture.product.id', self::TRAY)
            ->assertJsonPath('picture.product.name', 'صينية مثمّنة بوجه أملس')
            ->assertJsonPath('sign_in', false)
            ->assertJsonPath('products', []);
        $this->assertCard(['kind' => 'writing', 'text' => 'محمد وسارة', 'hand' => null, 'craft' => null, 'wish' => '', 'ready' => false]);
        $this->assertDatabaseCount('customer_scene_edits', 0);
    }

    public function test_between_several_products_the_customer_chooses(): void
    {
        $this->says = ['product' => 'صينية', 'text' => 'ليان', 'craft' => 'laser'];

        $answer = $this->ask('بدي صينية محفور عليها ليان')->assertJsonPath('response', 'على أي من هذه المنتجات تريد الكتابة؟')
            ->assertJsonPath('asked', true)->assertJsonPath('picture.product', null);
        $this->assertEqualsCanonicalizing([self::TRAY, self::CARVED_TRAY], $answer->json('products.*.id'));
        // What is known already waits for the choice.
        $this->assertCard(['kind' => 'writing', 'text' => 'ليان', 'hand' => null, 'craft' => 'laser', 'wish' => '', 'ready' => false]);

        // They can also answer in words.
        $this->says = ['product' => self::NAME];
        $choice = ['kind' => 'writing', 'product' => null, 'text' => 'ليان', 'craft' => 'laser'];
        $this->ask('المثمّنة', $this->after($choice, [self::CARVED_TRAY, self::TRAY]))->assertJsonPath('picture.product.id', self::TRAY)
            ->assertJsonPath('products', [])->assertJsonPath('response', 'بكل سرور. كيف تريد الاسم؟');
        $this->assertCard(['kind' => 'writing', 'text' => 'ليان', 'hand' => null, 'craft' => 'laser', 'wish' => '', 'ready' => false]);
    }

    public function test_what_was_just_shown_stands_first_in_the_choice_and_is_not_taken_silently(): void
    {
        $this->says = ['product' => 'صينية'];
        foreach ([[self::CARVED_TRAY, self::TRAY], [self::TRAY, self::CARVED_TRAY]] as [$shown, $other]) {
            $this->assertSame([$shown, $other], $this->ask('بدي اكتب اسم على صينية', $this->shown([self::VASE, $shown]))->json('products.*.id'));
        }

        // «عليها», and two products were shown: these two are the choice.
        $this->says = ['product' => ''];
        $this->assertSame([self::VASE, self::TRAY], $this->ask('بدي اكتب عليها اسم', $this->shown([self::VASE, self::TRAY]))->json('products.*.id'));
    }

    public function test_more_than_three_leave_the_way_to_the_others(): void
    {
        foreach (range(4, 6) as $id) {
            $this->product($id, (int) Product::query()->find(self::TRAY)->category_id, "صينية رقم $id", "Tray $id");
        }
        $this->says = ['product' => 'صينية', 'kind' => 'room'];

        $this->ask('بدي شوف صينية بغرفتي')->assertJsonCount(3, 'products')
            ->assertJsonPath('response', 'أي من هذه المنتجات تريد أن تراه في غرفتك؟ تجد غيرها في [صفحة المتجر](https://shop.test/shop).');
    }

    public function test_the_product_that_the_customer_named_or_whose_page_is_open_is_taken(): void
    {
        foreach ([self::NAME => self::TRAY, 'Carved tray' => self::CARVED_TRAY, 'فازة' => self::VASE] as $named => $meant) {
            $this->says = ['product' => $named];
            $this->ask('بدي اكتب اسم عليها', $this->shown([self::VASE, self::CARVED_TRAY]))->assertJsonPath('picture.product.id', $meant)->assertJsonPath('products', []);
        }
        foreach (['', 'صينية'] as $named) {
            $this->says = ['product' => $named];
            $this->ask('بدي اكتب اسم عليها', $this->shown([self::VASE, self::TRAY]), page: self::CARVED_TRAY)->assertJsonPath('picture.product.id', self::CARVED_TRAY);
        }
        $this->assertSame('صينية محفورة بأغصان', array_last($this->sent)['page_product']);

        // Another kind than the one on the page.
        $this->says = ['product' => 'فازة'];
        $this->ask('بدي فازة عليها اسم', page: self::CARVED_TRAY)->assertJsonPath('picture.product.id', self::VASE);
    }

    public function test_a_change_is_about_the_last_card_and_not_about_the_page_that_is_open(): void
    {
        $this->says = ['kind' => 'change', 'wish' => 'خلي الاسم أكبر'];
        $this->ask('خلي الاسم أكبر', $this->after(self::CARD), page: self::VASE)->assertJsonPath('picture.product.id', self::TRAY);

        $this->says = ['kind' => 'room'];
        $this->ask('كيف بتطلع بغرفتي؟', $this->after(self::CARD), page: self::VASE)->assertJsonPath('picture.product.id', self::VASE);
    }

    public function test_without_a_name_the_only_product_of_the_last_answer_is_meant(): void
    {
        $this->ask('بدي اكتب اسم عليها', $this->shown([self::VASE]))->assertJsonPath('picture.product.id', self::VASE);

        $this->ask('بدي هدية عليها اسم')->assertJsonPath('picture', null)->assertJsonPath('asked', true)->assertJsonPath('weak', false)->assertJsonPath('products', [])
            ->assertJsonPath('response', 'أي منتج تقصد؟ اكتب لي نوعه، مثل صينية أو صندوق، أو تصفّح [كل المنتجات](https://shop.test/shop).');
    }

    public function test_what_the_shop_does_not_have_gets_no_card(): void
    {
        $this->says = ['product' => 'سجادة', 'text' => 'ليان'];

        $this->ask('بدي سجادة عليها اسم ليان')->assertJsonPath('picture', null)->assertJsonPath('weak', true)
            ->assertJsonPath('response', 'لم أجد هذا المنتج في المتجر الآن. يمكنك تصفّح [كل المنتجات](https://shop.test/shop)، أو أن تصف ما تريده في [طلب مخصص](https://shop.test/custom-order).');
    }

    #[DataProvider('names')]
    public function test_the_name_stands_only_as_the_customer_wrote_it(string $asks, string $says, string $kept): void
    {
        $this->says = ['product' => self::NAME, 'text' => $says];

        $this->ask($asks)->assertJsonPath('picture.text', $kept)->assertJsonPath('picture.ready', false);
    }

    /** @return array<string, array{string, string, string}> */
    public static function names(): array
    {
        return [
            'letter for letter' => ['اكتبوا رؤى وآية على الصينية', 'رؤى وآية', 'رؤى وآية'],
            'whose last letter shares a byte with a quotation mark' => ['اكتبوا «ليث» على الصينية', 'ليث', 'ليث'],
            'in the case of the customer' => ['write sarah on a tray', 'Sarah', 'sarah'],
            'exact case later in the message' => ['Lina is my daughter. Write LINA.', 'LINA', 'LINA'],
            'a single digit' => ['Write 0 on the tray.', '0', '0'],
            'after a letter that only links' => ['بدي صينية لليان عليها اسمها', 'ليان', 'ليان'],
            'without its first letter, which only looks like a link' => ['اكتبوا ليان على الصينية', 'يان', ''],
            'without the first letter of another name' => ['اكتبوا وسيم على الصينية', 'سيم', ''],
            'in quotation marks' => ['اكتبوا «إلى أمي  الغالية» على الصينية', '«إلى أمي الغالية»', 'إلى أمي الغالية'],
            'another hamza' => ['اكتبوا رؤى على الصينية', 'رؤي', ''],
            'in other letters' => ['اكتبوا محمد على الصينية', 'Mohammad', ''],
            'only a part of a name' => ['اكتبوا سارة على الصينية', 'سار', ''],
            'made up' => ['بدي اسم على صينية', 'أحمد', ''],
            'too long for a product' => [str_repeat('كل عام وأنت بخير ', 6).'على الصينية', trim(str_repeat('كل عام وأنت بخير ', 6)), ''],
            'only signs' => ['اكتبوا !!! على الصينية', '!!!', ''],
        ];
    }

    public function test_the_current_spelling_wins_even_over_an_exact_match_earlier(): void
    {
        $this->says = ['product' => self::NAME, 'text' => 'Lina'];
        $this->ask('Write LINA.', [
            ['role' => 'user', 'content' => 'Lina is my daughter.'],
            ['role' => 'assistant', 'content' => 'What shall we write?'],
        ])->assertJsonPath('picture.text', 'LINA');
    }

    public function test_a_name_that_was_said_earlier_still_counts(): void
    {
        $this->says = ['product' => self::NAME, 'text' => 'ليان'];

        $this->ask('صينية', [['role' => 'user', 'content' => 'بدي هدية مكتوب عليها ليان'], ['role' => 'assistant', 'content' => 'أي منتج تقصد؟', 'asked' => true]])
            ->assertJsonPath('picture.text', 'ليان');
    }

    #[DataProvider('ways')]
    public function test_the_letters_and_the_way_they_are_made_are_only_what_the_customer_chose(string $asks, array $says, ?string $hand, ?string $craft): void
    {
        $this->says = ['product' => self::NAME, 'text' => 'ليان', ...$says];

        $this->ask($asks)->assertJsonPath('picture.hand', $hand)->assertJsonPath('picture.craft', $craft);
    }

    /** @return array<string, array{string, array<string, string>, string|null, string|null}> */
    public static function ways(): array
    {
        return [
            'both named' => ['اكتب ليان بخط الرقعة حفر ليزر على صينية', ['hand' => 'ruqaa', 'craft' => 'laser'], 'ruqaa', 'laser'],
            'in English' => ['Lian ليان in kufic, mother of pearl, on a tray', ['hand' => 'kufi', 'craft' => 'shell'], 'kufi', 'shell'],
            'engraved' => ['صينية محفور عليها ليان', ['craft' => 'laser'], null, 'laser'],
            'nothing of it said' => ['اكتب ليان على صينية', ['hand' => 'naskh', 'craft' => 'shell'], null, null],
            'a word of the product and not of the way' => ['اكتب ليان على الصينية المحفورة بأغصان', ['product' => 'صينية محفورة بأغصان', 'craft' => 'laser'], null, null],
            'beside such a word' => ['احفر ليان على الصينية المحفورة بأغصان', ['product' => 'صينية محفورة بأغصان', 'craft' => 'laser'], null, 'laser'],
            'made up' => ['اكتب ليان على صينية بالذهب', ['hand' => 'diwani', 'craft' => 'gold'], null, null],
        ];
    }

    public function test_an_arabic_hand_does_not_go_with_latin_letters(): void
    {
        $this->says = ['product' => 'Smooth octagonal tray', 'text' => 'Sarah', 'hand' => 'naskh'];

        $this->ask('Write Sarah in naskh on a tray')->assertJsonPath('picture.text', 'Sarah')->assertJsonPath('picture.hand', null);
    }

    #[DataProvider('wishes')]
    public function test_a_wish_is_told_in_the_words_of_the_customer(string $asks, string $says, string $kept): void
    {
        $this->says = ['kind' => 'change', 'product' => self::NAME, 'wish' => $says];

        $this->ask($asks)->assertJsonPath('response', "أريك المنتج كما طلبته: «{$kept}».");
        $this->assertCard(['kind' => 'change', 'text' => '', 'hand' => null, 'craft' => null, 'wish' => $kept, 'ready' => true]);
    }

    /** @return array<string, array{string, string, string}> */
    public static function wishes(): array
    {
        return [
            'copied' => ['بدي نفس الصينية بس خشبها أسود.', 'خشبها أسود.', 'خشبها أسود'],
            'with something that they did not say' => ['بدي الصينية خشبها أسود', 'خشبها أسود لامع بحواف ذهبية', 'بدي الصينية خشبها أسود'],
            'with «في» for their «بـ»' => ['بدي الصينية نقشها بالوسط أكبر', 'نقشها في الوسط أكبر', 'نقشها في الوسط أكبر'],
            'left out' => ['بدي الصينية خشبها أسود', '', 'بدي الصينية خشبها أسود'],
        ];
    }

    public function test_a_new_wish_must_come_from_the_current_message(): void
    {
        $this->says = ['kind' => 'change', 'wish' => 'gold trim'];
        $history = $this->after([...self::CARD, 'wish' => 'blue flowers']);
        $history[0]['content'] = 'Do you sell trays with gold trim?';

        $this->ask('Make the letters larger.', $history)
            ->assertJsonPath('picture.text', self::CARD['text'])
            ->assertJsonPath('picture.wish', "blue flowers\nMake the letters larger");
    }

    #[DataProvider('repeatedWords')]
    public function test_only_the_inscription_leaves_the_wish(string $message, string $wish, string $left): void
    {
        $this->says = ['product' => self::NAME, 'text' => 'Rose', 'wish' => $wish];
        $this->ask($message)->assertJsonPath('picture.text', 'Rose')->assertJsonPath('picture.wish', $left);
    }

    public static function repeatedWords(): array
    {
        return [
            ['Write Rose and add a rose pattern', 'Write Rose and add a rose pattern', 'Write and add a rose pattern'],
            ['Write Rose and add a Rose pattern', 'Write Rose and add a Rose pattern', 'Write and add a Rose pattern'],
            ['Write Rose and add a Rose pattern', 'add a Rose pattern', 'add a Rose pattern'],
            ['Use a Rose pattern and write Rose', 'Use a Rose pattern and write Rose', 'Use a Rose pattern and write'],
            ['Write Rose on Rosewood', 'Rose on Rosewood', 'on Rosewood'],
            ['Write “Rose” in gold', 'Rose in gold', 'in gold'],
        ];
    }

    public function test_a_name_carried_forward_does_not_consume_a_new_wish(): void
    {
        $this->says = ['kind' => 'change', 'wish' => 'add a Rose pattern'];
        $this->ask('add a Rose pattern', $this->after([...self::CARD, 'text' => 'Rose']))
            ->assertJsonPath('picture.text', 'Rose')->assertJsonPath('picture.wish', 'add a Rose pattern');
        $this->says['text'] = 'Rose';
        $this->ask('add a Rose pattern', $this->after([...self::CARD, 'text' => 'Rose']))
            ->assertJsonPath('picture.text', 'Rose')->assertJsonPath('picture.wish', 'add a Rose pattern');
    }

    public function test_the_name_is_not_said_a_second_time_in_the_wish(): void
    {
        $this->says = ['product' => self::NAME, 'text' => 'ليان', 'wish' => 'اسم ليان كبير'];

        $this->ask('صينية عليها اسم ليان كبير')->assertJsonPath('picture.wish', 'اسم كبير')->assertJsonPath('picture.text', 'ليان');
    }

    public function test_a_change_keeps_everything_that_was_chosen_before(): void
    {
        $this->says = ['kind' => 'change', 'craft' => 'laser', 'wish' => 'خلي الاسم أكبر'];

        $this->ask('خلي الاسم أكبر، وحفر ليزر بدل الصدف', $this->after(self::CARD))
            ->assertJsonPath('response', 'أكتب «محمد وسارة» بخط النسخ، محفوراً بالليزر، مع التعديل كما طلبته: «خلي الاسم أكبر».')
            ->assertJsonPath('picture.product.id', self::TRAY);
        $this->assertCard(['kind' => 'writing', 'text' => 'محمد وسارة', 'hand' => 'naskh', 'craft' => 'laser', 'wish' => 'خلي الاسم أكبر', 'ready' => true]);

        // Every picture starts again from the product's own photo, so all the wishes go with it.
        $this->says = ['kind' => 'change', 'wish' => 'خشبها أسود'];
        $this->ask('وخشبها أسود', $this->after([...self::CARD, 'craft' => 'laser', 'wish' => 'خلي الاسم أكبر']))
            ->assertJsonPath('picture.wish', "خلي الاسم أكبر\nخشبها أسود")->assertJsonPath('picture.craft', 'laser')
            ->assertJsonPath('response', 'أكتب «محمد وسارة» بخط النسخ، محفوراً بالليزر، مع التعديل كما طلبته: «خلي الاسم أكبر، خشبها أسود».');

        // The same wish once more changes nothing.
        $this->ask('خشبها أسود', $this->after([...self::CARD, 'wish' => 'خشبها أسود']))->assertJsonPath('picture.wish', 'خشبها أسود');
    }

    public function test_another_name_takes_the_place_of_the_first(): void
    {
        $this->says = ['text' => 'ليان'];

        $this->ask('لا، اكتب ليان', $this->after(self::CARD))->assertJsonPath('picture.text', 'ليان')
            ->assertJsonPath('picture.craft', 'shell')->assertJsonPath('response', 'أكتب «ليان» بخط النسخ، بالصدف.');
    }

    public function test_the_card_names_no_method_for_writing_on_copper(): void
    {
        $this->says = ['product' => 'فازة', 'text' => 'ليان', 'hand' => 'kufi', 'craft' => 'shell'];
        $this->ask('اكتب ليان بالصدف بخط كوفي على الفازة')->assertJsonPath('picture.product.id', self::VASE)
            ->assertJsonPath('picture.hand', 'kufi')->assertJsonPath('picture.craft', null);

        // Chosen while nobody knew yet which product it would be for.
        $this->says = ['text' => 'ليان'];
        $this->ask('اكتب ليان', $this->after([...self::CARD, 'product' => self::VASE]))
            ->assertJsonPath('picture.craft', null)->assertJsonPath('response', 'أكتب «ليان» بخط النسخ.');

        $this->says = ['text' => 'ليان', 'craft' => 'laser'];
        $this->ask('اكتب ليان حفر ليزر', $this->after([...self::CARD, 'product' => self::VASE]))
            ->assertJsonPath('picture.craft', null)->assertJsonPath('response', 'أكتب «ليان» بخط النسخ.');
    }

    public function test_another_product_begins_anew(): void
    {
        $this->says = ['product' => 'فازة', 'text' => 'ليان'];

        $this->ask('بدي كمان فازة عليها ليان', $this->after([...self::CARD, 'wish' => 'خلي الاسم أكبر']))->assertJsonPath('picture.product.id', self::VASE);
        $this->assertCard(['kind' => 'writing', 'text' => 'ليان', 'hand' => null, 'craft' => null, 'wish' => '', 'ready' => false]);
    }

    public function test_the_wishes_never_grow_beyond_what_the_picture_takes(): void
    {
        $long = trim(str_repeat('خشبها أسود ', 45));
        $this->says = ['kind' => 'change', 'wish' => $long];

        $this->ask($long, $this->after([...self::CARD, 'wish' => "الأولى\n".str_repeat('ب', 600)]))->assertJsonPath('picture.wish', $long);
    }

    public function test_a_product_in_the_room_of_the_customer(): void
    {
        $this->says = ['kind' => 'room', 'product' => 'فازة', 'text' => 'محمد', 'craft' => 'laser'];

        $this->ask('كيف بتطلع هي الفازة بغرفتي؟')->assertJsonPath('picture.product.id', self::VASE)
            ->assertJsonPath('response', 'أضف صورة المكان الذي تريد أن تضع فيه المنتج، وأريك كيف يبدو هناك.');
        $this->assertCard(['kind' => 'room', 'text' => '', 'hand' => null, 'craft' => null, 'wish' => '', 'ready' => false]);

        $this->says = ['kind' => 'room', 'wish' => 'حطها جنب الشباك'];
        $this->ask('حطها جنب الشباك', $this->after(['kind' => 'room', 'product' => self::VASE]))
            ->assertJsonPath('picture.wish', 'حطها جنب الشباك')->assertJsonPath('picture.ready', true)
            ->assertJsonPath('response', 'أريك المنتج في غرفتك من جديد، كما طلبته: «حطها جنب الشباك».');

        // A name on the tray says nothing about where it stands.
        $this->says = ['kind' => 'room'];
        $this->ask('وبغرفتي كيف بتطلع؟', $this->after([...self::CARD, 'wish' => 'خلي الاسم أكبر']))->assertJsonPath('picture.product.id', self::TRAY);
        $this->assertCard(['kind' => 'room', 'text' => '', 'hand' => null, 'craft' => null, 'wish' => '', 'ready' => false]);
    }

    public function test_a_guest_keeps_the_card_and_is_asked_to_sign_in(): void
    {
        $this->says = ['product' => self::NAME, 'text' => 'ليان'];

        $this->postJson('/api/chat', ['message' => 'صينية عليها ليان', 'session_id' => 's'])->assertOk()->assertJsonPath('sign_in', true)
            ->assertJsonPath('picture.text', 'ليان')
            ->assertJsonPath('response', 'بكل سرور. كيف تريد الاسم؟ ولأصنع لك الصورة أحتاج أن تسجّل الدخول أولاً.');
    }

    public function test_the_model_hears_which_card_stands_there_and_never_of_a_hidden_product(): void
    {
        $this->ask('خلي الاسم أكبر', $this->after(self::CARD));
        $this->assertSame(['product' => 'صينية مثمّنة بوجه أملس', 'kind' => 'writing', 'text' => 'محمد وسارة'], $this->sent[0]['conversation_history'][1]['picture_shown']);

        Product::query()->whereKey(self::TRAY)->update(['online_hidden' => true]);
        $this->ask('خلي الاسم أكبر', $this->after(self::CARD))->assertJsonPath('picture', null);
        $this->assertArrayNotHasKey('picture_shown', $this->sent[1]['conversation_history'][1]);
    }

    public function test_a_card_that_the_window_cannot_have_sent_is_refused(): void
    {
        foreach ([['kind' => 'gold'], ['product' => 'all'], ['text' => str_repeat('ا', 61)], ['hand' => 'diwani'], ['craft' => 'gold'], ['wish' => str_repeat('ا', 1001)]] as $wrong) {
            $this->ask('خلي الاسم أكبر', $this->after([...self::CARD, ...$wrong]))->assertUnprocessable();
        }
        $this->assertSame([], $this->sent);
    }

    /** @param  array<string, string>  $says */
    #[DataProvider('onTile')]
    public function test_no_name_is_offered_on_painted_tile(string $asks, array $says, ?int $page = null): void
    {
        $this->says = $says;

        $this->ask($asks, page: $page)->assertOk()->assertJsonPath('picture', null)->assertJsonPath('products', [])->assertJsonPath('asked', true)
            ->assertJsonPath('response', trans('assistant.tile', locale: 'ar').' '.trans('assistant.picture.elsewhere', locale: 'ar'));
    }

    /** @return array<string, array{0: string, 1: array<string, string>, 2?: int}> */
    public static function onTile(): array
    {
        return [
            'a name' => ['بدي زبدية مكتوب عليها ليان', ['product' => 'زبدية', 'text' => 'ليان']],
            'on the page of the bowl' => ['اكتبوا عليها ليان', ['text' => 'ليان'], self::BOWL],
            'as a change' => ['غيّر الاسم على هالزبدية لليان', ['kind' => 'change', 'product' => 'زبدية', 'text' => 'ليان']],
            'a logo, which is no text' => ['حط شعار شركتي على الزبدية', ['kind' => 'change', 'product' => 'زبدية', 'wish' => 'شعار شركتي']],
            // The model said nothing of it, so the wish is the customer's whole message.
            'left out by the model' => ['حطولي لوجو شركتي على الزبدية', ['kind' => 'change', 'product' => 'زبدية']],
            'in the picture of a room' => ['كيف بتطلع الزبدية بغرفتي وعليها اسم ليان؟', ['kind' => 'room', 'product' => 'زبدية', 'wish' => 'وعليها اسم ليان']],
            'only its category says tile' => ['بدي فنجان عليه اسم سارة', ['product' => 'فنجان', 'text' => 'سارة']],
        ];
    }

    public function test_why_tile_carries_no_name_is_said_also_beside_another_product_or_none(): void
    {
        $tile = trans('assistant.tile', locale: 'ar');
        // The shop's only vase is of copper.
        $this->says = ['product' => 'فازة', 'text' => 'ليان'];
        $this->ask('بدي اسم ليان على فازة قيشاني')->assertOk()->assertJsonPath('picture.product.name', 'فازة نحاس منقوشة')->assertJsonPath('also', $tile);
        $this->says['product'] = 'طاولة';
        $this->ask('بدي اسم ليان على طاولة قيشاني')->assertJsonPath('picture', null)->assertJsonPath('weak', true)->assertJsonPath('also', $tile);
    }

    public function test_tile_can_have_another_colour_or_stand_in_the_room_and_is_left_out_of_a_choice_for_a_name(): void
    {
        $this->says = ['kind' => 'change', 'product' => 'زبدية', 'wish' => 'لونها أخضر'];
        $this->ask('بدي هالزبدية لونها أخضر')->assertJsonPath('picture.product.id', self::BOWL);
        $this->says = ['kind' => 'room', 'product' => 'زبدية'];
        $this->ask('كيف بتطلع هالزبدية بغرفتي؟')->assertJsonPath('picture.product.id', self::BOWL);
        // One that has words on it already may stand in the room.
        $this->says['wish'] = 'المكتوب عليها جنب الشباك';
        $this->ask('حط الزبدية المكتوب عليها جنب الشباك')->assertJsonPath('picture.product.id', self::BOWL);

        $this->says = ['text' => 'ليان'];
        $this->ask('اكتب عليه ليان', $this->shown([self::BOWL, self::CARVED_TRAY]))->assertJsonPath('picture.product.id', self::CARVED_TRAY);
    }

    public function test_an_english_conversation_is_answered_in_english(): void
    {
        $this->language = 'en';
        $this->says = ['kind' => 'change', 'craft' => 'laser', 'wish' => 'make the name bigger'];

        $this->ask('make the name bigger, laser instead of shell', $this->after([...self::CARD, 'text' => 'Sarah', 'hand' => null]))
            ->assertJsonPath('response', 'I will write “Sarah”, engraved by laser, changed as you asked: “make the name bigger”.');
    }

    /** @param  array<string, mixed>  $card */
    private function assertCard(array $card): void
    {
        $this->assertSame($card, collect((array) $this->last->json('picture'))->except('product')->all());
    }

    private TestResponse $last;

    /** @param  list<array<string, mixed>>  $history */
    private function ask(string $message, array $history = [], ?int $page = null): TestResponse
    {
        return $this->last = $this->postJson('/api/customers/chat', ['message' => $message, 'session_id' => 'browser-session', 'conversation_history' => $history, 'page_product' => $page]);
    }

    /**
     * @param  array<string, mixed>  $card
     * @param  list<int>  $products  the rows to choose from
     * @return list<array<string, mixed>>
     */
    private function after(array $card, array $products = []): array
    {
        return [['role' => 'user', 'content' => 'مرحبا'], ['role' => 'assistant', 'content' => 'بكل سرور. كيف تريد الاسم؟', 'products' => $products, 'picture' => $card]];
    }

    /**
     * @param  list<int>  $products
     * @return list<array<string, mixed>>
     */
    private function shown(array $products): array
    {
        return [['role' => 'assistant', 'content' => 'هذه منتجات من المتجر.', 'products' => $products]];
    }

    private function product(int $id, int $category, string $name, string $english): void
    {
        Product::query()->forceCreate(['id' => $id, 'name' => $name, 'name_en' => $english, 'old_price' => 78, 'category_id' => $category, 'status' => 'active', 'amount' => 5]);
    }
}
