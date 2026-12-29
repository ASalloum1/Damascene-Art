<?php

namespace Tests\Unit;

use App\Services\assistant\Amounts;
use App\Services\assistant\AnswerCheck;
use App\Services\assistant\FoundProduct;
use App\Services\assistant\OwnerFacts;
use App\Services\assistant\Question;
use App\Support\Lettering;
use Carbon\CarbonImmutable;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** What the owner settled about shell, tile and wood is said by us and never by a model (#199). */
class AssistantOwnerFactsTest extends TestCase
{
    private const VASE = 'فازة قيشاني بخط عربي';

    /** @return array<string, array{string, list<string>, 2?: string}> what is asked, about what, and the product whose page is open */
    public static function questions(): array
    {
        return self::byTheirWords([
            ['الصدف عندكم طبيعي ولا صناعي؟', ['shell']],
            ['هالصدف طبيعي؟', ['shell']],
            ['صدفه أصلي؟', ['shell']],
            ['عرق اللؤلؤ حقيقي ولا تقليد؟', ['shell']],
            ['طبيعي ولا صناعي؟', ['shell']],
            ['Is the mother-of-pearl real?', ['shell']],
            ['شو نوع الصدف؟', ['shell']],
            ['من أي صدف بتشتغلوا؟', ['shell']],
            ['What kind of shell do you use?', ['shell']],
            ['Do you use artificial shell?', ['shell']],
            ['كيف أنظف الصدف؟', []],
            ['شو معنى نقوش الصدف؟', []],
            ['طبيعي هالصدف؟', ['shell']],
            ['لماذا يُدمج العظم الطبيعي مع الصدف؟', []],
            ['بدي صندوق بصدف أبيض', []],
            ['بقدر حطه بالضوء الطبيعي؟ عليه صدف', []],
            ['فيكن تكتبوا اسم بنتي على فنجان قيشاني؟', ['tile']],
            ['بدي شعار شركتي على فازة قيشاني', ['tile']],
            ['Can you engrave a tile vase?', ['tile']],
            ['هل يمكن حفر القيشاني بالليزر؟', ['tile']],
            ['ممكن النقش على فنجان قيشاني؟', ['tile']],
            ['فيكن تعملوا طباعة على القيشاني؟', ['tile']],
            ['بقدر نظف نقش القيشاني بالماء؟', []],
            ['فيني أكتب اسم بنتي عليها؟', ['tile'], self::VASE],
            ['فيني أكتب اسم بنتي عليها؟', [], 'صينية نحاس'],
            ['هل تكتبون الاسم بالليزر على النحاس؟', ['metal']],
            ['How is lettering done on copper?', ['metal']],
            ['Do you laser names on wood and brass?', ['metal']],
            ['هل تكتبون الاسم بالليزر على الخشب والنحاس؟', ['metal']],
            ['Can I put my name on brass?', []],
            ['How do I clean an engraved brass coffee set?', []],
            ['How do I clean brass lettering?', []],
            ['كيف أنظف الكتابة على النحاس؟', []],
            ['كيف تتم الكتابة على النحاس؟', ['metal']],
            ['How do you write my name on it?', ['metal'], 'صينية نحاس'],
            ['فيني أكتب اسم بنتي على صندوق خشب؟', [], self::VASE],
            // These are in the shop, with their words already on them.
            ['في فنجان قيشاني عليه كتابة عربية؟', []],
            ['بدي فازة قيشاني عليها اسم الله', []],
            ['شو اسم هالفازة القيشاني؟', []],
            ['من أي خشب هالصندوق؟', ['wood']],
            ['هالخشب شو نوعه؟', ['wood']],
            ['هاد خشب جوز؟', ['wood']],
            ['عندكم شي من السنديان؟', ['wood']],
            ['زان ولا جوز؟', ['wood']],
            ['What kind of wood is it?', ['wood']],
            ['Is it olive wood?', ['wood']],
            ['كيف أنظف خشب الجوز؟', []],
            ['عندي طاولة سنديان مكسورة، بترمموها؟', []],
            ['بدي صندوق محفور بوردة', []],
            ['بدي هدية متل باقة من الورد', []],
            ['بتنصحوا بالليمون لتلميع النحاس؟', []],
            ['كيف بحافظ على لمعان الصدف الطبيعي؟', ['shell']],
            ['كيف بحافظ على اللمعان الطبيعي للصدف؟', []],
            ['لماذا تفضلون خشب الجوز؟', []],
            ['هاد الصدف اللي عليه طبيعي؟', ['shell']],
            ['هالصندوق خشبه جوز وصدفه طبيعي؟', ['shell', 'wood']],
        ]);
    }

    /** @param  list<string>  $facts */
    #[DataProvider('questions')]
    public function test_what_a_customer_asks_about(string $message, array $facts, ?string $page = null): void
    {
        $this->assertSame($facts, OwnerFacts::asked($this->question($message, $page)));
    }

    #[DataProvider('followUps')]
    public function test_a_short_follow_up_can_refer_to_the_material_just_discussed(string $asked, string $answer, string $next, array $facts): void
    {
        $question = new Question($next, 's', [
            ['role' => 'user', 'content' => $asked],
            ['role' => 'assistant', 'content' => $answer],
        ], CarbonImmutable::now());

        $this->assertSame($facts, OwnerFacts::asked($question));
    }

    public static function followUps(): array
    {
        return [
            ['فيه صدف؟', 'نعم.', 'طبيعي؟', ['shell']],
            ['What is the inlay?', 'Mother-of-pearl.', 'Is it genuine?', ['shell']],
            ['فيه صدف؟', 'نعم.', 'هل الجلد طبيعي؟', []],
            ['What is the inlay?', 'Mother-of-pearl.', 'Is natural light safe?', []],
            ['What is it?', 'A leather bag.', 'Is it genuine?', []],
            ['Can I order painted tiles?', 'Yes.', 'Can I engrave it?', ['tile']],
            ['Can I order painted tiles?', 'Yes.', 'Can I engrave this wood?', []],
            ['هل تكتبون الاسم على النحاس؟', 'نعم.', 'بالليزر؟', ['metal']],
            ['Do you write names on copper?', 'Yes.', 'By laser?', ['metal']],
            ['Do you sell brass trays?', 'Yes.', 'By laser?', []],
            ['هل هذا خشب؟', 'نعم.', 'شو نوعه؟', ['wood']],
        ];
    }

    /** @return array<string, array{string, bool|string, 2?: string}> what a model says in an ordinary answer, whether it stays or what is left of it, and what was asked */
    public static function sentences(): array
    {
        $shell = 'الصدف عندكم طبيعي ولا صناعي؟';
        $tile = 'بتكتبوا اسم على القيشاني؟';
        $wood = 'من أي خشب بتصنعوا؟';

        return self::byTheirWords([
            // The claim goes, and the sentence stays where it can stand without it.
            ['الصدف الطبيعي لا يحب العطور.', 'الصدف لا يحب العطور.'],
            ['نستخدم الصدف البحري والنهري الطبيعي بنسبة 100%.', 'نستخدم الصدف البحري والنهري.'],
            ['نطعّم الخشب بصدفٍ طبيعيٍّ يُقطع يدوياً.', 'نطعّم الخشب بصدفٍ يُقطع يدوياً.'],
            ['كل قطعنا مطعّمة بعرق اللؤلؤ الأصلي.', 'كل قطعنا مطعّمة بعرق اللؤلؤ.'],
            ['We only use natural river and sea shells.', 'We only use river and sea shells.'],
            ['Natural mother-of-pearl never loses its luster.', 'Mother-of-pearl never loses its luster.'],
            ['الصدف طبيعي.', false],
            ['الصدف الذي نستخدمه طبيعي.', false],
            ['The shell we use is natural.', false],
            ['الصدف مادة طبيعية تحتفظ بجمالها.', false],
            ['نستخدم مواد طبيعية تماماً مثل الصدف.', false],
            ['نستخدم الصدف، ولا نلجأ إلى البدائل البلاستيكية.', false],
            ['We use shell, never plastic substitutes.', false],
            ['الصدف طبيعي وليس صناعياً.', false],
            ['نستخدم الصدف الطبيعي بدلاً من الصناعي.', false],
            ['صدفنا طبيعي وليس صناعياً.', false],
            ['صدف طبيعي لا صناعي.', false],
            ['Our shell is natural rather than synthetic.', false],
            ['Our shell is natural, not artificial.', false],
            ['We use natural shell instead of synthetic.', false],
            ['We use natural, not artificial shell.', false],
            ['Some products have natural shell and some artificial.', true],
            ['Keep shell in natural light rather than artificial light.', true],
            ['Abalone shell is celebrated for its deep, iridescent waves reflecting hues of blue, green, and purple, giving it unique vitality.', true],
            ['الصدف في هذا المنتج صناعي.', false],
            // What the owner settled stays as it was said. To somebody who asks, the sentence for it is ours.
            ['بعض المنتجات بصدف طبيعي وبعضها بصدف صناعي.', true],
            ['بعض المنتجات بصدف طبيعي وبعضها بصدف صناعي.', false, $shell],
            ['في منتجاتنا صدف طبيعي وآخر صناعي، ويحدد الفريق النوع قبل الشراء.', true],
            ['الصدف طبيعي في بعض المنتجات وصناعي في أخرى.', true],
            ['اسألوا الفريق إن كان الصدف طبيعياً أو صناعياً.', true],
            ['Our products use natural or artificial shell.', true],
            ['Some products have natural shell and others have artificial shell.', true],
            ['Some products have natural shell and others have artificial shell.', false, $shell],
            ['نستخدم الصدف الطبيعي ونرفض الصدف الصناعي.', false],
            ['نستخدم الصدف الطبيعي ولا نستخدم الصدف الصناعي.', false],
            ['We use natural shell and never artificial shell.', false],
            ['We choose natural shell and avoid artificial shell.', false],
            // One half that is right excuses nothing in the other.
            ['الفرق بين الصدف الطبيعي والصناعي واضح، وصدفنا كله طبيعي.', false],
            ['يوجد صدف طبيعي وصناعي، ونحن نستخدم الصدف الطبيعي.', false],
            ['You can tell natural from artificial shell, and ours is all natural.', false],
            ['نطعّم الخشب بالصدف يدوياً.', true],
            ['للحفاظ على لمعان الصدف الهادئ، تجنّبوا المواد القاسية.', true],
            ['يكتسب الصدف نغمة عاجية من تفاعله الطبيعي مع الضوء.', true],
            ['امسح الصدف بقطعة من القطن الطبيعي.', true],
            ['Keep the shell away from natural light.', true],
            ['كل موادنا طبيعية.', true],
            ['كل موادنا طبيعية.', false, $shell],
            ['نعم، بالتأكيد.', false, $shell],
            ['No, we use only shell.', false, 'Do you use artificial shell?'],
            ['لا، نستخدم الصدف فقط.', false, $shell],
            ['لا تقلق، نغلّف الهدايا.', true],
            ['كل الصدف عنا طبيعي.', false],
            ['كل الصدف عنّا طبيعي.', false, 'شو نوع الصدف؟'],
            ['يصنعه حرفيونا يدوياً.', true, $shell],
            ['نعم، بالتأكيد.', true],
            ['يمكننا كتابة اسمك على القيشاني.', false],
            ['يمكن وضع عبارة على فناجين القيشاني.', false],
            ['We can engrave your logo on the tile vases.', false],
            ['نعم، يمكن حفر القيشاني بالليزر.', false],
            ['بيصير حفر على القيشاني.', false],
            ['لا يمكن نقش القيشاني المرسوم.', true],
            ['لا يمكن نقش القيشاني المرسوم.', false, $tile],
            ['لا يمكن نقش كتابة على القيشاني، ويمكن طلبها على الخشب أو النحاس.', true],
            ['Names and logos cannot be engraved on painted ceramic tiles.', true],
            ["We can't write names on tiles.", true],
            ['لا مشكلة، يمكننا كتابة اسمك على القيشاني.', false],
            ['لا يمكن حفر القيشاني، لكن يمكننا كتابة الاسم عليه.', false],
            ['Tiles cannot be engraved, but we can print your name on them.', false],
            ['لا يمكن النقش على القيشاني، لكن يمكن على الخشب أو النحاس.', true],
            ['لا يمكن حفر القيشاني، ونكتب الاسم عليه بالريشة.', false],
            ['لا يمكن حفر القيشاني، ونرسم اسمك عليه.', false],
            ['Tiles cannot be engraved; we paint your name on them.', false],
            ['حرفيون سوريون يحفرون الخشب ويطعّمونه ويرسمون القيشاني باليد.', true],
            ['حرفيونا يحفرون الخشب ويكتبون اسمك على القيشاني.', false],
            ['يمكنك تنظيف نقش القيشاني بقطعة قماش.', true],
            ['في متجرنا فازات قيشاني عليها كتابة عربية.', true],
            ['فنجان من القيشاني عليه اسم مكتوب بالخط العربي.', true],
            ['يمكننا كتابة اسمك على صندوق خشب.', true],
            ['We engrave your name on brass by hand.', false],
            ['We use a laser for names on brass and wood.', false],
            ['We use a laser for names on wood and copper.', false],
            ['نكتب الاسم بالليزر على الخشب والنحاس.', false],
            ['نكتب الاسم على النحاس والخشب بالليزر.', false],
            ['Names can go on wood by laser or on copper and brass.', true],
            ['We offer laser lettering on wood and writing on brass.', true],
            ['We offer laser lettering on wood and on brass.', false],
            ['Names can go on wood by laser and on brass by hand.', false],
            ['نكتب على الخشب بالصدف أو الليزر وعلى النحاس.', true],
            ['نكتب الاسم على النحاس بالليزر.', false],
            ['The engraved brass coffee set has six cups.', true],
            ['Gently pass a soft cloth over engraved brass lettering without scrubbing the grooves.', true],
            ['Damascus has a long history of brass engraving.', true],
            ['Names can go on copper and brass.', true],
            ['We engrave names on wood by laser.', true],
            ['نكتب الاسم الذي تريده.', false, $tile],
            ['صندوقنا من خشب المشمش.', false],
            ['نستخدم خشب السنديان والبلوط.', false],
            ['We work with walnut and apricot wood.', false],
            ['خشب المشمش ليس من أخشابنا.', true],
            ['Poplar is a light wood outside our range.', true],
            ['We do not use oak wood.', true],
            ['We do not use oak wood.', false, $wood],
            ['نستخدم خشب المشمش وليس الجوز فقط.', false],
            ['We use not only walnut but also apricot wood.', false],
            ['Our woods include lemon wood and exclude apricot.', true],
            ['We do not use nails; the frame is oak wood.', false],
            ['لا نستخدم المسامير، والإطار من خشب البلوط.', false],
            ['لا نستخدم البلوط، ونستخدم خشب الصنوبر.', false],
            ['We use apricot wood outside our standard range.', false],
            ['نصنعها من خشب الجوز.', true],
            ['نصنعها من خشب الجوز.', false, $wood],
            ['امسح الخشب بقماشة جافة.', true, $wood],
            ['نقش الورد على الخشب يستغرق أياماً.', true],
        ]);
    }

    #[DataProvider('sentences')]
    public function test_what_a_model_may_say_of_it_in_an_ordinary_answer(string $said, bool|string $left, string $asked = 'مرحبا'): void
    {
        $check = AnswerCheck::aboutTheStore([$asked], [], asked: OwnerFacts::asked($this->question($asked)));

        $this->assertSame(is_string($left) ? $left : ($left ? $said : ''), $check->keep($said));
    }

    /**
     * The model answers from these texts. One that fails here either says something else than the owner settled, or says
     * it right in words that OwnerFacts takes for a wrong claim: then a customer would read it without them.
     */
    public function test_the_stores_own_texts_pass_the_check_as_they_are(): void
    {
        // Each of these loses a word or a sentence, and what is left is true and complete.
        $known = ['PRD-325 en', 'MAT-007 ar', 'MAT-007 en', 'CST-165 ar', 'CST-165 en'];
        $changed = [];
        foreach (json_decode((string) file_get_contents(__DIR__.'/../../../ai-services/damascene-chatbot/damascene_knowledge_base.json'), true, flags: JSON_THROW_ON_ERROR) as $entry) {
            foreach (['ar', 'en'] as $language) {
                [$asked, $said] = [$entry["question_$language"], $entry["answer_$language"]];
                if (OwnerFacts::asked($this->question($asked)) !== []) {
                    continue; // The sentence for it is ours.
                }
                $left = AnswerCheck::aboutTheStore([$asked], [], array_column(Amounts::in($said), 'value'))->keep($said);
                if ($left !== $said && ! in_array("{$entry['id']} $language", $known, true)) {
                    $changed["{$entry['id']} $language"] = ['said' => $said, 'left' => $left];
                }
            }
        }

        $this->assertSame([], $changed);
    }

    public function test_beside_products_a_wood_stands_in_their_own_text(): void
    {
        $box = $this->product('صندوق', 'خشب جوز مطعّم بالصدف.');
        $check = AnswerCheck::aboutProducts([$box], ['بدي صندوق']);

        foreach (['خشب جوز بنقش هندسي', 'صندوق من الجوز.', 'A walnut box.'] as $said) {
            $this->assertSame($said, $check->keep($said));
        }
        foreach (['خشب زيتون بنقش هندسي', 'من خشب الجوز والزان.', 'An olive wood box.'] as $said) {
            $this->assertSame('', $check->keep($said));
        }
    }

    public function test_a_description_cannot_add_a_wood_to_the_owners_list(): void
    {
        $check = AnswerCheck::aboutProducts([$this->product('Box', 'Oak wood and walnut.')], ['Show me a box.']);

        $this->assertSame('', $check->keep('An oak box.'));
        $this->assertSame('', $check->keep('صندوق من خشب البلوط.'));
        $this->assertSame('A walnut box.', $check->keep('A walnut box.'));
    }

    private function question(string $message, ?string $page = null): Question
    {
        return new Question($message, 's', [], CarbonImmutable::now(), page: $page === null ? null : $this->product($page));
    }

    private function product(string $name, ?string $details = null): FoundProduct
    {
        $lettering = match ($name) {
            self::VASE => Lettering::NONE,
            'صينية نحاس' => Lettering::NO_SHELL,
            default => Lettering::ANY,
        };

        return new FoundProduct(1, $name, null, 95.0, null, true, $details, null, 1, 'منتجات', lettering: $lettering);
    }

    /**
     * @param  list<array{string, mixed, 2?: string}>  $rows
     * @return array<string, array{string, mixed, 2?: string}>
     */
    private static function byTheirWords(array $rows): array
    {
        return array_combine(array_map(fn (array $row): string => $row[0].(isset($row[2]) ? " ($row[2])" : ''), $rows), $rows);
    }
}
