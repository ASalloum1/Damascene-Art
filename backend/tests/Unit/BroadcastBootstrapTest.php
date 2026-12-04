<?php

namespace Tests\Unit;

use PHPUnit\Framework\TestCase;
use Symfony\Component\Process\Process;

class BroadcastBootstrapTest extends TestCase
{
    public function test_package_discovery_without_an_environment_uses_the_null_connection(): void
    {
        $process = $this->discoverPackages();

        $this->assertSame(0, $process->getExitCode(), $process->getOutput().$process->getErrorOutput());
        $this->assertStringContainsString('BROADCAST_CONNECTION=null', $process->getOutput());
    }

    public function test_explicit_reverb_without_credentials_still_fails_bootstrap(): void
    {
        $process = $this->discoverPackages(['BROADCAST_CONNECTION' => 'reverb']);
        $output = $process->getOutput().$process->getErrorOutput();

        $this->assertSame(1, $process->getExitCode(), $output);
        $this->assertStringContainsString('Failed to create broadcaster for connection "reverb"', $output);
        $this->assertStringContainsString('$auth_key', $output);
        $this->assertStringContainsString('null given', $output);
    }

    private function discoverPackages(array $overrides = []): Process
    {
        $backend = dirname(__DIR__, 2);
        $scratch = sys_get_temp_dir().'/damascene-bootstrap-'.bin2hex(random_bytes(8));
        $environment = [];

        foreach (array_keys($_SERVER + $_ENV + getenv()) as $name) {
            if ($name === 'BROADCAST_CONNECTION' || str_starts_with($name, 'REVERB_')) {
                $environment[$name] = false;
            }
        }

        // Avoid loading a developer's environment or any cached configuration.
        $environment['APP_CONFIG_CACHE'] = $scratch.'-config.php';
        $environment['APP_PACKAGES_CACHE'] = $scratch.'-packages.php';
        $environment['APP_SERVICES_CACHE'] = $scratch.'-services.php';

        $script = <<<'PHP'
            require $argv[1].'/vendor/autoload.php';
            $app = require $argv[1].'/bootstrap/app.php';
            $app->useEnvironmentPath($argv[2]);
            $status = $app->handleCommand(new Symfony\Component\Console\Input\ArrayInput([
                'command' => 'package:discover', '--no-ansi' => true,
            ]));
            fwrite(STDOUT, "\nBROADCAST_CONNECTION=".$app['config']->get('broadcasting.default')."\n");
            exit($status);
            PHP;

        $process = new Process([PHP_BINARY, '-r', $script, $backend, $scratch], $backend, array_replace($environment, $overrides));
        $process->run();

        return $process;
    }
}
