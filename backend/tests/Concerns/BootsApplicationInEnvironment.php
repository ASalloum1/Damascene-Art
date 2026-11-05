<?php

namespace Tests\Concerns;

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Bootstrap\LoadConfiguration;

/**
 * Boots the application in the APP_ENV returned by applicationEnvironment()
 * instead of the "testing" environment that phpunit.xml sets. Use it for code
 * that reads the environment while the app boots, such as routes that are only
 * registered in the local environment.
 */
trait BootsApplicationInEnvironment
{
    abstract protected function applicationEnvironment(): string;

    /**
     * @return Application
     */
    public function createApplication()
    {
        $app = require Application::inferBasePath().'/bootstrap/app.php';
        $environment = $this->applicationEnvironment();

        // Runs before the service providers boot, so the route files already
        // see the chosen environment.
        $app->afterBootstrapping(LoadConfiguration::class, function (Application $app) use ($environment): void {
            $app['config']->set('app.env', $environment);
            $app['env'] = $environment;
        });

        $app->make(Kernel::class)->bootstrap();

        return $app;
    }
}
