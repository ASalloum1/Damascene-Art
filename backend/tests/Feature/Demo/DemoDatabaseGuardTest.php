<?php

namespace Tests\Feature\Demo;

use PHPUnit\Framework\Attributes\DataProvider;
use SQLite3;
use Tests\TestCase;

/** The demo commands replace a whole database, so they touch only one they made themselves (#420). */
class DemoDatabaseGuardTest extends TestCase
{
    private string $folder;

    protected function setUp(): void
    {
        parent::setUp();
        $this->folder = sys_get_temp_dir().'/damascene-demo-'.bin2hex(random_bytes(6));
        mkdir($this->folder);
    }

    protected function tearDown(): void
    {
        exec('rm -rf '.escapeshellarg($this->folder));
        parent::tearDown();
    }

    /** @return array<string, array{string}> */
    public static function commands(): array
    {
        return ['build' => ['demo:build'], 'reset' => ['demo:reset']];
    }

    #[DataProvider('commands')]
    public function test_a_store_database_is_refused_and_stays_as_it_was(string $command): void
    {
        $path = $this->folder.'/store.sqlite';
        $store = new SQLite3($path);
        $store->exec("CREATE TABLE products (name TEXT); INSERT INTO products VALUES ('A real product')");
        $store->close();
        $before = hash_file('sha256', $path);

        $this->artisan($command, ['--database' => $path])
            ->expectsOutputToContain('was not made by demo:build')
            ->assertFailed();

        $this->assertSame($before, hash_file('sha256', $path));
        $this->assertSame(['store.sqlite'], array_values(array_diff(scandir($this->folder), ['.', '..'])));
    }

    #[DataProvider('commands')]
    public function test_somebody_elses_folder_beside_the_database_is_refused_and_stays_as_it_was(string $command): void
    {
        mkdir($this->folder.'/demo.sqlite.files');
        file_put_contents($this->folder.'/demo.sqlite.files/holiday.jpg', 'a photo');

        $this->artisan($command, ['--database' => $this->folder.'/demo.sqlite'])
            ->expectsOutputToContain('demo.sqlite.files was not made by demo:build')
            ->assertFailed();

        $this->assertSame('a photo', file_get_contents($this->folder.'/demo.sqlite.files/holiday.jpg'));
        $this->assertFileDoesNotExist($this->folder.'/demo.sqlite');
    }

    #[DataProvider('commands')]
    public function test_a_file_that_is_no_database_is_refused_and_stays_as_it_was(string $command): void
    {
        foreach (['empty.sqlite' => '', 'notes.txt' => str_repeat('my notes ', 200)] as $name => $contents) {
            file_put_contents($this->folder.'/'.$name, $contents);

            $this->artisan($command, ['--database' => $this->folder.'/'.$name])
                ->expectsOutputToContain('was not made by demo:build')
                ->assertFailed();

            $this->assertSame($contents, file_get_contents($this->folder.'/'.$name));
        }
    }
}
