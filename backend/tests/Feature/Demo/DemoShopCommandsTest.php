<?php

namespace Tests\Feature\Demo;

use PDO;
use Tests\TestCase;

/** Building the shop of the defense and putting it back (#420). */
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

    public function test_a_reset_puts_back_what_a_rehearsal_changed_for_an_application_that_is_running(): void
    {
        $this->artisan('demo:build', ['--database' => $this->path, '--as-of' => '2026-12-26 18:00'])->assertSuccessful();
        $running = new PDO('sqlite:'.$this->path);
        $tables = $this->tables($running);
        $this->assertContains('products', $tables);
        $running->exec('DROP TABLE wish_lists');

        $this->artisan('demo:reset', ['--database' => $this->path, '--as-of' => '2026-12-26 21:00'])
            ->expectsOutputToContain('is back as it was built today')
            ->assertSuccessful();

        $this->assertSame($tables, $this->tables($running));
    }

    public function test_a_reset_on_a_later_day_builds_the_shop_again(): void
    {
        $this->artisan('demo:build', ['--database' => $this->path, '--as-of' => '2026-12-26 18:00'])->assertSuccessful();

        // 00:30 on the 27th in Damascus is still the 26th in UTC.
        $this->artisan('demo:reset', ['--database' => $this->path, '--as-of' => '2026-12-27 00:30'])
            ->expectsOutputToContain('was built again')
            ->assertSuccessful();
        $this->artisan('demo:reset', ['--database' => $this->path, '--as-of' => '2026-12-27 09:00'])
            ->expectsOutputToContain('is back as it was built today')
            ->assertSuccessful();
    }

    /** @return list<string> */
    private function tables(PDO $database): array
    {
        return $database->query("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")->fetchAll(PDO::FETCH_COLUMN);
    }
}
