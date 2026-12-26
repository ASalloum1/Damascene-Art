<?php

namespace Tests\Feature\Demo;

use App\Models\Product;
use Carbon\CarbonImmutable;
use Database\Seeders\Demo\DemoDatabase;
use Database\Seeders\Demo\ProductPhotos;
use Database\Seeders\Demo\ShopBooks;
use Database\Seeders\Demo\ShopPlan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\PendingCommand;
use Tests\TestCase;

/** What the demo shop holds after its months were played (#420). One build serves every test here. */
class DemoShopStoryTest extends TestCase
{
    /** The defense is on this day, a Saturday early in its month. */
    private const AS_OF = '2027-01-09 12:30';

    private static ?string $folder = null;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
        if (self::$folder === null) {
            self::$folder = sys_get_temp_dir().'/damascene-story-'.bin2hex(random_bytes(6));
            mkdir(self::$folder);
            $this->build('demo.sqlite')->assertSuccessful();
        }
        (new DemoDatabase(self::$folder.'/demo.sqlite'))->connect();
        $this->travelTo(CarbonImmutable::parse(self::AS_OF, 'Asia/Damascus')->utc());
    }

    public static function tearDownAfterClass(): void
    {
        exec('rm -rf '.escapeshellarg((string) self::$folder));
        self::$folder = null;
        parent::tearDownAfterClass();
    }

    public function test_the_figures_of_every_place_agree(): void
    {
        $this->assertSame([], app(ShopBooks::class)->differences());
    }

    public function test_every_product_of_the_plan_is_in_the_shop_with_its_photos_and_both_languages(): void
    {
        $plan = ShopPlan::fromFile();
        $products = Product::query()->with('productImages')->orderBy('id')->get();

        $this->assertSame(array_column($plan->products, 'name'), $products->pluck('name')->all());
        foreach (array_values($plan->products) as $index => $entry) {
            $this->assertSame([$entry['name_en'], $entry['details_en']], [$products[$index]->name_en, $products[$index]->details_en]);
            $this->assertCount(count($entry['photos']), $products[$index]->productImages);
        }
    }

    public function test_every_branch_sold_in_every_month_and_the_branches_differ(): void
    {
        $months = DB::table('in_store_sales')->selectRaw("store_id, strftime('%Y-%m', confirmed_at) AS month, COUNT(*) AS sales")->groupBy('store_id', 'month')->get();

        $this->assertCount(3 * 4, $months);
        $this->assertCount(3, $months->where('month', '2026-12')->pluck('sales')->unique());
        $days = DB::table('in_store_sales')->selectRaw('date(confirmed_at) AS day, COUNT(*) AS sales')->groupBy('day')->pluck('sales');
        $this->assertGreaterThan(3 * $days->min(), $days->max());
    }

    public function test_one_product_is_sold_out_and_one_has_a_few_pieces_left(): void
    {
        $left = DB::table('store_stock_balances')->join('products', 'products.id', '=', 'product_id')
            ->selectRaw('products.name_en, SUM(quantity) AS pieces')->groupBy('product_id')->pluck('pieces', 'name_en');

        $this->assertSame(0, (int) $left['Box with a star and circles in shell']);
        $this->assertSame(3, (int) $left['Backgammon box with shell inlay']);
        $this->assertGreaterThan(5, $left->except(['Box with a star and circles in shell', 'Backgammon box with shell inlay'])->min());
    }

    public function test_a_second_build_gives_the_same_shop(): void
    {
        $this->build('second.sqlite')->assertSuccessful();

        $this->assertSame($this->content('demo.sqlite'), $this->content('second.sqlite'));
    }

    private function build(string $name): PendingCommand
    {
        $this->app->bind(ProductPhotos::class, fn ($app, array $folders): StandInPhotos => new StandInPhotos(self::$folder.'/photos', self::$folder.'/photos'));

        return $this->artisan('demo:build', ['--database' => self::$folder.'/'.$name, '--as-of' => self::AS_OF]);
    }

    /** @return array<string, string> a fingerprint of each table's rows, without the salted password hashes */
    private function content(string $name): array
    {
        (new DemoDatabase(self::$folder.'/'.$name))->connect();
        $content = [];
        foreach (DB::table('sqlite_master')->where('type', 'table')->orderBy('name')->pluck('name') as $table) {
            $rows = DB::table($table)->get()->map(fn (object $row): array => array_diff_key((array) $row, ['password' => true]));
            $content[$table] = $rows->count().' '.hash('xxh128', $rows->toJson());
        }

        return $content;
    }
}
