<?php

namespace App\ApiDocs;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Closes the API reference everywhere but in development. A server without APP_ENV counts as
 * production (config/app.php), so a forgotten setting closes it too. Nobody's account opens it.
 */
final class DevelopmentOnly
{
    /** @param  Closure(Request): Response  $next */
    public function handle(Request $request, Closure $next): Response
    {
        abort_unless(app()->environment('local'), 404);

        return $next($request);
    }
}
