<?php

namespace Tests\Feature\Demo;

use Database\Seeders\Demo\AccountNames;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** What a build needs before it starts (#420). DemoShopStoryTest builds the shop itself. */
class DemoShopCommandsTest extends TestCase
{
    private string $folder;

    private string $path;

    protected function setUp(): void
    {
        parent::setUp();
        $this->folder = sys_get_temp_dir().'/damascene-demo-'.bin2hex(random_bytes(6));
        mkdir($this->folder);
        $this->path = $this->folder.'/demo.sqlite';
    }

    protected function tearDown(): void
    {
        exec('rm -rf '.escapeshellarg($this->folder));
        parent::tearDown();
    }

    public function test_a_build_without_the_photos_says_which_are_missing_and_leaves_nothing_behind(): void
    {
        config(['demo.photos_path' => $this->folder.'/nowhere']);

        $this->artisan('demo:build', ['--database' => $this->path])
            ->expectsOutputToContain('blue-chest: the photo homepage-13/hero-window.png is not in '.$this->folder.'/nowhere.')
            ->assertFailed();

        $this->assertSame([], glob($this->folder.'/*'));
    }

    /** @return array<string, array{?string, string}> what the file holds, and what the build says, with %s for its path */
    public static function namesFilesThatCannotBeUsed(): array
    {
        return [
            'no file' => [null, 'The names file %s (DEMO_NAMES_PATH) is missing or cannot be read.'],
            'no list' => ['{"زمرّد": "الكاشف"}', 'The names file %s is not a JSON object with a list of `people`.'],
            'an account the shop does not have' => ['{"people": [{"email": "customer999@example.com", "first_name": "زمرّد", "last_name": "الكاشف"}]}', 'The names file %s names an account that the demo shop does not have: customer999@example.com.'],
            'a name pasted into the email field' => ['{"people": [{"email": "زمرّد الكاشف"}]}', 'The names file %s names an account that the demo shop does not have: number 1 of its people.'],
            'half a name' => ['{"people": [{"email": "customer1@example.com", "first_name": "زمرّد", "last_name": " "}]}', 'The names file %s lacks the first_name or the last_name of customer1@example.com.'],
        ];
    }

    #[DataProvider('namesFilesThatCannotBeUsed')]
    public function test_a_names_file_that_cannot_be_used_stops_the_build_without_showing_a_name(?string $text, string $problem): void
    {
        $names = $this->folder.'/names.json';
        if ($text !== null) {
            file_put_contents($names, $text);
        }
        config(['demo.names_path' => $names, 'demo.photos_path' => $this->folder.'/nowhere']);

        $this->artisan('demo:build', ['--database' => $this->path])
            ->expectsOutputToContain(sprintf($problem, $names))
            ->doesntExpectOutputToContain('زمرّد')
            ->doesntExpectOutputToContain('الكاشف')
            ->assertFailed();

        $this->assertSame($text === null ? [] : [$names], glob($this->folder.'/*'));
    }

    public function test_without_a_names_file_everybody_keeps_the_name_that_is_written_in_the_repository(): void
    {
        $this->assertSame(['ليان', 'الحسيني'], AccountNames::read('', [])->of('customer1@example.com', 'ليان', 'الحسيني'));
    }
}
