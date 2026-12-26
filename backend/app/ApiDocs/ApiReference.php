<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Configuration\ParametersExtractors;
use Dedoc\Scramble\Generator;
use Dedoc\Scramble\Infer\Scope\Index;
use Dedoc\Scramble\Scramble;
use Dedoc\Scramble\Support\OperationExtensions\ParameterExtractor\PathParametersExtractor;
use Illuminate\Contracts\Routing\UrlRoutable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Routing\Route;
use Illuminate\Routing\Router;
use Illuminate\Support\Str;

/**
 * The API reference (#419) as one OpenAPI document: the page, the exported file, the tests and the
 * counts of the report all read this one.
 *
 * Scramble works out the shapes of fields and answers from the code. This class adds what it cannot
 * know: the names and the order (contents.php), who may call a route, and how it refuses.
 */
final class ApiReference
{
    /** The words that the code behind a part of the address knows. It answers 404 to any other. */
    private const ADDRESS_WORDS = [
        'audience' => ['public', 'vip'], // BackofficeService::findCoupon()
        'kind' => ['contact'], // BackofficeService::resolveMessageModel()
        'source' => ['customer', 'product'], // BackofficeService::findReview(): a rating of the store or a review of a product
    ];

    /** @var array<string, array<string, mixed>>|null */
    private ?array $examples = null;

    public function __construct(
        private Router $router,
        private RouteAccess $access,
        private Refusals $refusals,
        private RequestFields $fields,
    ) {}

    /** @return array<string, array<string, array<string, string>>> role, topic, «METHOD uri», name */
    public static function contents(): array
    {
        return require __DIR__.'/contents.php';
    }

    /** @return array<string, string> «METHOD uri» of the main routes, and what each does */
    public static function mainRoutes(): array
    {
        return require __DIR__.'/main-routes.php';
    }

    /**
     * Why a route of this server is not in the document, or null when it has to be there.
     */
    public static function reasonToLeaveOut(Route $route): ?string
    {
        return match (true) {
            Str::startsWith($route->uri(), ['docs/api']) => 'It is this reference itself.',
            Str::is(['api/admin/tables', 'api/admin/insert'], $route->uri()) => 'A look into the database for developers. It exists only in the local environment.',
            Str::is('_scramble/*', $route->uri()) => 'A tool of the library behind this reference. It answers only in development.',
            Str::is(['/', 'up', 'storage/*'], $route->uri()) => 'Laravel’s own page, health check and public files, not the API.',
            default => null,
        };
    }

    /** @return array<string, mixed> */
    public function document(): array
    {
        $routes = [];
        foreach ($this->router->getRoutes() as $route) {
            $routes[self::nameOf($route)] = $route;
        }
        $made = $this->fieldsAndAnswers(array_filter($routes, fn (Route $route): bool => self::reasonToLeaveOut($route) === null));
        $schemas = $this->schemas($made['components']['schemas'] ?? []);

        $tags = $groups = $paths = [];
        foreach (self::contents() as $role => $topics) {
            foreach ($topics as $topic => $names) {
                $tag = Str::slug("$role $topic");
                $tags[] = ['name' => $tag, 'x-displayName' => $topic];
                $groups[$role][] = $tag;
                foreach (array_intersect_key($names, $routes) as $name => $title) {
                    $method = strtolower(Str::before($name, ' '));
                    $uri = self::address($routes[$name]);
                    $paths[$uri][$method] = $this->operation($routes[$name], $title, $tag, $made['paths'][$uri][$method], $schemas);
                }
            }
        }

        return $this->withUsedComponents([
            'openapi' => $made['openapi'],
            'info' => [
                'title' => 'Damascene Art API',
                'version' => '1.0.0',
                'description' => trim((string) file_get_contents(__DIR__.'/introduction.md')),
            ],
            'servers' => [['url' => '/', 'description' => 'The server this page comes from']],
            'tags' => $tags,
            'x-tagGroups' => array_map(fn (string $role, array $tags): array => ['name' => $role, 'tags' => $tags], array_keys($groups), $groups),
            'paths' => $paths,
            'components' => ['securitySchemes' => RouteAccess::SCHEMES, 'schemas' => $schemas],
        ]);
    }

    public function json(int $flags = 0): string
    {
        return json_encode($this->document(), $flags | JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    /** The route's address in the document, which has no sign for a part that can be left out. */
    public static function address(Route $route): string
    {
        return '/'.str_replace('?}', '}', $route->uri());
    }

    private static function nameOf(Route $route): string
    {
        return $route->methods()[0].' '.$route->uri();
    }

    /**
     * What Scramble makes of these routes.
     *
     * @param  array<string, Route>  $routes
     * @return array<string, mixed>
     */
    private function fieldsAndAnswers(array $routes): array
    {
        config(['scramble.extensions' => [WrappedAnswerType::class, ResolvedResource::class, NamedShape::class, KnownCalls::class, JoinedLists::class, ConditionalValues::class, OptionalKeys::class, TransactionResult::class, NumericColumns::class, UnknownAnswerPart::class]]);
        Scramble::throwOnError(); // else its RequestBodyExtension leaves the fields of a route out in silence
        $config = Scramble::registerApi('reference', ['api_path' => ''])
            ->routes(fn (Route $route): bool => isset($routes[self::nameOf($route)]))
            ->withParametersExtractors(fn (ParametersExtractors $extractors) => $extractors->use([
                PathParametersExtractor::class, DocumentFields::class,
            ]));
        // A class takes over what Scramble already knows of its parent (its ShallowClassReflectionDefinitionBuilder).
        // Read after the plain collection, a collection of models would lose the type of its items, so it goes first.
        app(Index::class)->getClass(Collection::class);

        return Schemas::tidied(Schemas::decoded(json_encode(app(Generator::class)($config), JSON_THROW_ON_ERROR)));
    }

    /**
     * @param  array<string, mixed>  $made
     * @param  array<string, array<string, mixed>>  $schemas
     * @return array<string, mixed>
     */
    private function operation(Route $route, string $title, string $tag, array $made, array $schemas): array
    {
        $access = $this->access->of($route);
        $answers = array_filter($made['responses'] ?? [], fn (int|string $status): bool => (int) $status < 400, ARRAY_FILTER_USE_KEY);
        $name = self::nameOf($route);
        $example = $this->examples()[$name] ?? null;
        $body = $made['requestBody'] ?? null;
        if (isset($example['fields'], $body)) {
            $body['content'] = array_map(fn (array $content): array => $content + ['example' => $example['fields']], $body['content']);
        }
        if ($example) {
            $answers[$example['status']]['content']['application/json']['example'] = $example['answer'];
        }

        $refusals = $this->refusalsOf($route, $access);
        // ApiFormRequest adds it for this field only.
        if (! isset(array_first($body['content'] ?? [])['schema']['properties']['max_quantity_per_order'])) {
            unset($refusals[422]['content']['application/json']['schema']['properties']['global_order_limit']);
        }

        return array_filter([
            'tags' => [$tag],
            'summary' => $title,
            'description' => implode("\n\n", array_filter([self::mainRoutes()[$name] ?? null, '**Who may call it:** '.$access->who, $access->limit, ...$this->notesOnTheAddress($route, $made), Schemas::openPartsOf($answers, $schemas)])),
            'operationId' => Str::camel(Str::slug(strtr($name, ['/' => ' ', '{' => ' ', '}' => ' ', '_' => ' ']))),
            'parameters' => [...array_map(fn (array $parameter): array => $this->withItsWords($parameter, $route), $made['parameters'] ?? []), ...$access->parameters],
            'requestBody' => $body,
        ]) + [
            'responses' => Schemas::withValuesAsExamples($answers) + $refusals,
            'security' => $access->security,
        ];
    }

    /**
     * A part of the address that takes only some words, with these words.
     *
     * @param  array<string, mixed>  $parameter
     * @return array<string, mixed>
     */
    private function withItsWords(array $parameter, Route $route): array
    {
        $pattern = $route->wheres[$parameter['name']] ?? '';
        $words = preg_match('/^[\w-]+(\|[\w-]+)+$/', $pattern) ? explode('|', $pattern) : self::ADDRESS_WORDS[$parameter['name']] ?? [];
        if ($parameter['in'] === 'path' && $words) {
            $parameter['schema']['enum'] = $words;
        }

        return $parameter;
    }

    /** @return array<string, array{fields?: array<string, mixed>, status: int, answer: mixed}> of the main routes, written by MainRoutesTest */
    private function examples(): array
    {
        return $this->examples ??= Schemas::decoded((string) file_get_contents(__DIR__.'/main-route-examples.json'));
    }

    /**
     * What the standard has no sign for.
     *
     * @param  array<string, mixed>  $made
     * @return list<string|null>
     */
    private function notesOnTheAddress(Route $route, array $made): array
    {
        return [
            preg_match('/\{(\w+)\?\}/', $route->uri(), $optional) ? "`$optional[1]` can be left out of the address." : null,
            $route->methods()[0] === 'DELETE' && in_array('query', array_column($made['parameters'] ?? [], 'in'), true) ? 'The fields can also be sent in the body, as our own pages do.' : null,
        ];
    }

    /** @return array<int, array<string, mixed>> the answers of a route that refuse, by status */
    private function refusalsOf(Route $route, Access $access): array
    {
        $refusals = $access->refusals;
        $formRequests = $route->signatureParameters(['subClass' => FormRequest::class]);
        $checksFields = $formRequests !== [];
        foreach ($formRequests as $parameter) {
            foreach (['prepareForValidation', 'failedAuthorization', 'rules', 'failedValidation'] as $check) {
                $refusals = [...$refusals, ...$this->refusals->of($parameter->getType()->getName(), $check)];
            }
        }
        if ($class = $route->getControllerClass()) {
            $refusals = [...$refusals, ...$this->refusals->of($class, $route->getActionMethod())];
            $checksFields = $checksFields || $this->fields->areChecked($class, $route->getActionMethod());
        }
        if ($route->signatureParameters(['subClass' => UrlRoutable::class])) {
            $refusals[] = new Refusal(404);
        }
        if ($checksFields) {
            $refusals[] = new Refusal(422, [], ['errors' => null]);
        }

        return RefusalAnswers::from($refusals);
    }

    /**
     * A record can be loaded with some of its columns, so none of a model's fields is promised. The
     * other shapes are our resources.
     *
     * @param  array<string, array<string, mixed>>  $schemas
     * @return array<string, array<string, mixed>>
     */
    private function schemas(array $schemas): array
    {
        foreach ($schemas as $name => $schema) {
            if (is_a("App\\Models\\$name", Model::class, true)) {
                unset($schemas[$name]['required']);
            } else {
                $schemas[$name] = Schemas::withValuesAsExamples($schema);
            }
        }
        foreach (require __DIR__.'/model-additions.php' as $name => $fields) {
            $schemas[$name] ??= ['type' => 'object', 'title' => $name];
            $hidden = array_flip(array_keys($fields, null, true));
            $schemas[$name]['properties'] = array_diff_key(($schemas[$name]['properties'] ?? []) + $fields, $hidden);
        }

        return $schemas;
    }

    /**
     * Leaves out the schemas that no route of the document mentions.
     *
     * @param  array<string, mixed>  $document
     * @return array<string, mixed>
     */
    private function withUsedComponents(array $document): array
    {
        $used = [];
        $look = function (array $part) use (&$look, &$used, $document): void {
            foreach ($part as $key => $value) {
                if ($key === '$ref' && ! isset($used[$name = Str::afterLast($value, '/')])) {
                    $used[$name] = true;
                    $look($document['components']['schemas'][$name]);
                } elseif (is_array($value)) {
                    $look($value);
                }
            }
        };
        $look($document['paths']);
        $document['components']['schemas'] = array_intersect_key($document['components']['schemas'], $used);

        return $document;
    }
}
