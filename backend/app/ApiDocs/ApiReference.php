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
use stdClass;

/**
 * The API reference (#419) as one OpenAPI document: the page, the exported file, the tests and the
 * counts of the report all read this one.
 *
 * Scramble works out the shapes of fields and answers from the code. This class adds what it cannot
 * know: the names and the order (contents.php), who may call a route, and how it refuses.
 */
final class ApiReference
{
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

        $tags = $groups = $paths = [];
        foreach (self::contents() as $role => $topics) {
            foreach ($topics as $topic => $names) {
                $tag = Str::slug("$role $topic");
                $tags[] = ['name' => $tag, 'x-displayName' => $topic];
                $groups[$role][] = $tag;
                foreach (array_intersect_key($names, $routes) as $name => $title) {
                    $method = strtolower(Str::before($name, ' '));
                    $uri = self::address($routes[$name]);
                    $paths[$uri][$method] = $this->operation($routes[$name], $title, $tag, $made['paths'][$uri][$method]);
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
            'components' => ['securitySchemes' => RouteAccess::SCHEMES, 'schemas' => $this->schemas($made['components']['schemas'] ?? [])],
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
        config(['scramble.extensions' => [WrappedAnswerType::class, KnownCalls::class, JoinedLists::class, ConditionalValues::class, OptionalKeys::class, TransactionResult::class, NumericColumns::class, UnknownAnswerPart::class]]);
        Scramble::throwOnError(); // else its RequestBodyExtension leaves the fields of a route out in silence
        $config = Scramble::registerApi('reference', ['api_path' => ''])
            ->routes(fn (Route $route): bool => isset($routes[self::nameOf($route)]))
            ->withParametersExtractors(fn (ParametersExtractors $extractors) => $extractors->use([
                PathParametersExtractor::class, DocumentFields::class,
            ]));
        // A class takes over what Scramble already knows of its parent (its ShallowClassReflectionDefinitionBuilder).
        // Read after the plain collection, a collection of models would lose the type of its items, so it goes first.
        app(Index::class)->getClass(Collection::class);

        return $this->tidied(self::decoded(json_encode(app(Generator::class)($config), JSON_THROW_ON_ERROR)));
    }

    /**
     * JSON with its objects as arrays, except the empty one: `{}` and `[]` say different things.
     */
    public static function decoded(string $json): mixed
    {
        $asArrays = function (mixed $part) use (&$asArrays): mixed {
            return is_array($part) || $part instanceof stdClass && $part != new stdClass ? array_map($asArrays, (array) $part) : $part;
        };

        return $asArrays(json_decode($json, flags: JSON_THROW_ON_ERROR));
    }

    /**
     * @param  array<mixed>  $part
     * @return array<mixed>
     */
    private function tidied(array $part): array
    {
        $part = array_map(fn (mixed $inner): mixed => is_array($inner) ? $this->tidied($inner) : $inner, $part);
        // Scramble writes the numbers of an `in:` rule as texts.
        if (($part['type'] ?? null) === 'integer' && isset($part['enum'])) {
            $part['enum'] = array_map(intval(...), $part['enum']);
        }
        // PHP says «array» for a list and for a set of named values alike.
        if (in_array('array', (array) ($part['type'] ?? null), true) && ($part['items'] ?? null) == new stdClass) {
            unset($part['items']);
            $part['type'] = [...(array) $part['type'], 'object'];
        }

        // A list written item by item in the code is a list all the same.
        if (isset($part['prefixItems'])) {
            $part['items'] = $this->anyOf($part['prefixItems']);
            unset($part['prefixItems'], $part['minItems'], $part['maxItems'], $part['additionalItems']);
        }

        return $part;
    }

    /**
     * One schema for several values: the same shape once, whatever words were written into it.
     *
     * @param  non-empty-list<array<string, mixed>|stdClass>  $schemas
     * @return array<string, mixed>|stdClass
     */
    private function anyOf(array $schemas): array|stdClass
    {
        $withoutValues = function (array|stdClass $schema) use (&$withoutValues): array|stdClass {
            return is_array($schema)
                ? array_map(fn (mixed $part): mixed => is_array($part) ? $withoutValues($part) : $part, array_diff_key($schema, ['const' => 0, 'enum' => 0]))
                : $schema;
        };
        $shapes = array_values(array_unique(array_map($withoutValues, $schemas), SORT_REGULAR));

        return match (true) {
            count($schemas) === 1 => $schemas[0],
            count($shapes) === 1 => $shapes[0],
            default => ['anyOf' => $shapes],
        };
    }

    /**
     * @param  array<string, mixed>  $made
     * @return array<string, mixed>
     */
    private function operation(Route $route, string $title, string $tag, array $made): array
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
        // ValidatesApiRequests adds it for this field only.
        if (! isset(array_first($body['content'] ?? [])['schema']['properties']['max_quantity_per_order'])) {
            unset($refusals[422]['content']['application/json']['schema']['properties']['global_order_limit']);
        }

        return array_filter([
            'tags' => [$tag],
            'summary' => $title,
            'description' => implode("\n\n", array_filter([self::mainRoutes()[$name] ?? null, '**Who may call it:** '.$access->who, $access->limit, ...$this->notesOnTheAddress($route, $made), $this->openPartsOf($answers)])),
            'operationId' => Str::camel(Str::slug(strtr($name, ['/' => ' ', '{' => ' ', '}' => ' ', '_' => ' ']))),
            'parameters' => [...($made['parameters'] ?? []), ...$access->parameters],
            'requestBody' => $body,
        ]) + [
            'responses' => $this->withValuesAsExamples($answers) + $refusals,
            'security' => $access->security,
        ];
    }

    /** @return array<string, array{fields?: array<string, mixed>, status: int, answer: mixed}> of the main routes, written by MainRoutesTest */
    private function examples(): array
    {
        return $this->examples ??= self::decoded((string) file_get_contents(__DIR__.'/main-route-examples.json'));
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

    /**
     * Names the parts of an answer that the page cannot describe, because the code does not say what
     * they hold.
     *
     * @param  array<int|string, mixed>  $answers
     */
    private function openPartsOf(array $answers): ?string
    {
        $open = [];
        $look = function (mixed $schema, string $path) use (&$look, &$open): void {
            $schema = (array) $schema;
            $types = (array) ($schema['type'] ?? []);
            $isKnown = $types !== [] || isset($schema['$ref']) || isset($schema['anyOf']);
            if (! $isKnown || in_array('array', $types, true) && ! isset($schema['items']) || in_array('object', $types, true) && ! isset($schema['properties']) && ! isset($schema['additionalProperties'])) {
                $open[] = $path === '' ? 'the whole answer' : "`$path`";
            }
            if (isset($schema['properties']) && ($schema['additionalProperties'] ?? null) == new stdClass) {
                $open[] = "more of `$path`";
            }
            foreach ($schema['anyOf'] ?? [] as $choice) {
                $look($choice, $path);
            }
            foreach ($schema['properties'] ?? [] as $key => $part) {
                $look($part, ltrim("$path.$key", '.'));
            }
            if (isset($schema['items'])) {
                $look($schema['items'], $path.'[]');
            }
        };
        foreach ($answers as $answer) {
            if (isset($answer['content']['application/json'])) {
                $look($answer['content']['application/json']['schema'] ?? [], '');
            }
        }

        return $open === [] ? null : '**Not described yet:** '.implode(', ', array_unique($open)).'.';
    }

    /**
     * The values in an answer come from the lines that write them, and another line may write another
     * value. So they are examples, not the whole list.
     *
     * @param  array<mixed>  $answer
     * @return array<mixed>
     */
    private function withValuesAsExamples(array $answer): array
    {
        if (isset($answer['type']) && is_string($answer['type']) && (array_key_exists('const', $answer) || is_array($answer['enum'] ?? null))) {
            $answer['examples'] = $answer['enum'] ?? [$answer['const']];
            unset($answer['const'], $answer['enum']);
        }

        return array_map(fn (mixed $part): mixed => is_array($part) ? $this->withValuesAsExamples($part) : $part, $answer);
    }

    /** @return array<int, array<string, mixed>> the answers of a route that refuse, by status */
    private function refusalsOf(Route $route, Access $access): array
    {
        $refusals = $access->refusals;
        $formRequests = $route->signatureParameters(['subClass' => FormRequest::class]);
        $checksFields = $formRequests !== [];
        foreach ($formRequests as $parameter) {
            $refusals = [...$refusals, ...$this->refusals->of($parameter->getType()->getName(), 'failedValidation')];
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
     * A record can be loaded with some of its columns, so none of a model's fields is promised.
     *
     * @param  array<string, array<string, mixed>>  $schemas
     * @return array<string, array<string, mixed>>
     */
    private function schemas(array $schemas): array
    {
        foreach ($schemas as $name => $schema) {
            if (is_a("App\\Models\\$name", Model::class, true)) {
                unset($schemas[$name]['required']);
            }
        }
        foreach (require __DIR__.'/model-additions.php' as $name => $fields) {
            $schemas[$name] ??= ['type' => 'object', 'title' => $name];
            $schemas[$name]['properties'] = ($schemas[$name]['properties'] ?? []) + $fields;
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
