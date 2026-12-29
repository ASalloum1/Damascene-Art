<?php

namespace Tests\Feature\ApiDocs;

use App\ApiDocs\ApiReference;
use App\ApiDocs\FieldRules;
use App\ApiDocs\ReferencePage;
use App\ApiDocs\RequestFields;
use App\ApiDocs\Schemas;
use App\Http\Controllers\admins\PortalController;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Opis\JsonSchema\Errors\ErrorFormatter;
use Opis\JsonSchema\Validator;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use RuntimeException;
use stdClass;
use Tests\Concerns\CreatesPortalFixtures;
use Tests\Fixtures\ChecksItsOwnRequest;

/**
 * The API reference (#419) says what the server really does.
 */
class ApiReferenceTest extends ApiReferenceTestCase
{
    use CreatesPortalFixtures;

    public function test_every_route_of_the_server_is_on_the_page(): void
    {
        $missing = [];
        foreach (app('router')->getRoutes() as $route) {
            /** @var Route $route */
            $name = $route->methods()[0].' '.$route->uri();
            if (! isset($this->reference()['paths'][ApiReference::address($route)][strtolower($route->methods()[0])]) && ApiReference::reasonToLeaveOut($route) === null) {
                $missing[] = $name;
            }
        }

        $this->assertSame([], $missing, 'Add a line for each of these to app/ApiDocs/contents.php, under the role that calls it.');
    }

    public function test_the_table_of_contents_names_only_routes_that_exist_and_each_once(): void
    {
        $routes = collect(app('router')->getRoutes())->map(fn (Route $route): string => $route->methods()[0].' '.$route->uri());
        $named = collect(ApiReference::contents())->collapse()->flatMap(fn (array $titles): array => array_keys($titles));

        $this->assertSame([], $named->diff($routes)->values()->all(), 'These routes are gone. Remove their lines from app/ApiDocs/contents.php.');
        $this->assertSame([], $named->duplicates()->values()->all());
    }

    public function test_every_route_says_its_name_its_role_and_topic_and_who_may_call_it(): void
    {
        $topics = array_column($this->reference()['tags'], 'x-displayName', 'name');
        $groups = [];
        foreach ($this->reference()['x-tagGroups'] as $group) {
            $groups += array_fill_keys($group['tags'], $group['name']);
        }
        $this->assertEqualsCanonicalizing(['Customer', 'Admin', 'Branch manager', 'Online manager', 'General'], array_unique(array_values($groups)));

        foreach ($this->operations() as $route => $operation) {
            $this->assertNotEmpty($operation['summary'], $route);
            $this->assertCount(1, $operation['tags'], $route);
            $this->assertArrayHasKey($operation['tags'][0], $groups, $route);
            $this->assertArrayHasKey($operation['tags'][0], $topics, $route);
            $this->assertStringContainsString('**Who may call it:** ', $operation['description'], $route);
            $this->assertArrayHasKey('security', $operation, $route);
        }
    }

    public function test_every_part_of_every_answer_is_described(): void
    {
        $open = [];
        foreach ($this->operations() as $route => $operation) {
            if (preg_match('/\*\*Not described yet:\*\* (.+)/', $operation['description'], $parts)) {
                $open[$route] = $parts[1];
            }
        }

        $this->assertSame([], $open, 'Give these answers a class in app/Http/Resources, or say what they hold with @scramble-return.');
    }

    public function test_no_answer_is_a_whole_record_of_the_database(): void
    {
        $records = array_filter(array_keys($this->reference()['components']['schemas']), fn (string $shape): bool => class_exists("App\\Models\\$shape"));

        $this->assertSame([], array_values($records), 'A new column of their tables would reach the caller by itself. Give each a class in app/Http/Resources that lists its fields.');
    }

    public function test_sign_in_is_described_as_it_is(): void
    {
        $schemes = $this->reference()['components']['securitySchemes'];
        $this->assertSame(['type' => 'apiKey', 'in' => 'cookie', 'name' => 'damascene_customer_session'], array_diff_key($schemes['customerSession'], ['description' => 0]));
        $this->assertSame(['type' => 'apiKey', 'in' => 'cookie', 'name' => 'damascene_staff_session'], array_diff_key($schemes['staffSession'], ['description' => 0]));
        $this->assertSame(['type' => 'apiKey', 'in' => 'header', 'name' => 'X-XSRF-TOKEN'], array_diff_key($schemes['csrfToken'], ['description' => 0]));
        $this->assertSame(['type' => 'http', 'scheme' => 'bearer'], array_diff_key($schemes['scannerKey'], ['description' => 0]));

        // A customer's page needs the customer session, and the CSRF header only to change something.
        $this->assertSame([['customerSession' => []]], $this->operation('GET /api/customers/orders')['security']);
        $this->assertSame([['customerSession' => [], 'csrfToken' => []]], $this->operation('POST /api/customers/checkout')['security']);
        $this->assertSame([['staffSession' => [], 'csrfToken' => []]], $this->operation('POST /api/admin/products')['security']);
        // Signing in itself needs the guest session that the CSRF route gives, not an account.
        $this->assertStringContainsString('Anyone', $this->operation('POST /api/staff/login')['description']);
        $this->assertSame([['staffSession' => [], 'csrfToken' => []]], $this->operation('POST /api/staff/login')['security']);
        $this->assertSame([['scannerKey' => []]], $this->operation('GET /api/pos/phone')['security']);
        $this->assertSame([], $this->operation('GET /api/customers/products')['security']);
        $this->assertStringContainsString('admin', $this->operation('GET /api/admin/dashboard')['description']);

        $signed = array_column($this->operation('GET /api/scene/marketing-drafts/{draft}/preview')['parameters'], 'required', 'name');
        $this->assertTrue($signed['signature'] && $signed['expires']);
    }

    public function test_a_route_that_refuses_a_part_of_the_staff_says_so(): void
    {
        $this->signInPortal($this->createStoreManagerWithStore()[0]);
        $refused = [];
        foreach ($this->operations() as $route => $operation) {
            [$method, $uri] = explode(' ', $route);
            $isForStaff = $operation['security'] === [['staffSession' => []]] && Str::startsWith($uri, '/api/staff/') && ! str_contains($uri, '{');
            if ($isForStaff || $uri === '/api/staff/support-conversations/{conversation}/claim' || $uri === '/api/staff/scene/marketing/{draft}/save') {
                $status = $this->json($method, strtr($uri, ['{conversation}' => '1', '{draft}' => (string) Str::uuid()]))->status();
                $this->assertSame($status === 403, ! preg_match('/branch manager|Anyone|Any signed-in member/', $operation['description']), "$route answers a branch manager with $status.");
                $refused[$status === 403][] = $route;
            }
        }
        $this->assertContains('GET /api/staff/support-conversations', $refused[true]);
        $this->assertContains('GET /api/staff/internal-conversations', $refused[false]);
    }

    public function test_request_fields_and_their_rules_come_from_the_code(): void
    {
        // From a constant of another class spread into the rules.
        $quote = $this->bodyFields('POST /api/admin/special-requests/{specialOrder}/quote');
        $this->assertSame('number', $quote['price']['type']);
        $this->assertSame(5000, $quote['message']['maxLength']);
        // From a method of the form request, and from its own list.
        $this->assertSame(100, $this->bodyFields('POST /api/admin/categories')['name']['maxLength']);
        $this->assertArrayHasKey('product_cart_id', $this->bodyFields('POST /api/customers/product-carts/plus-one'));
        $this->assertArrayHasKey('address_id', $this->bodyFields('POST /api/customers/checkout'));
        // From a helper that gets the field's name.
        $this->assertSame(['state', 'code'], array_keys($this->bodyFields('POST /api/customers/google/verify')));
        // From the query string that a controller hands to a service.
        $this->assertEqualsCanonicalizing(['search', 'role', 'status'], array_column($this->operation('GET /api/admin/users')['parameters'], 'name'));
    }

    public function test_a_field_needed_only_in_some_cases_is_not_called_required_and_says_when_it_is(): void
    {
        foreach ([
            // The rule names the case.
            'POST /api/admin/coupons' => ['customer_ids' => 'Only when `audience` is `vip`. Required then.'],
            // A condition in PHP, told by the comment above the rule.
            'POST /api/customers/checkout' => ['country' => 'Required without `address_id`'],
            // One of the two branches requires it.
            'POST /api/customers/special-orders' => ['budget' => 'Required when `type` is `custom`.', 'organization' => 'Only when `type` is `wholesale`. Required then.'],
            // The rules of one kind of request.
            'POST /api/store-manager/product-requests' => ['items' => 'Only when `type` is `restock`. Required then.'],
        ] as $route => $fields) {
            $body = $this->resolved(array_values($this->operation($route)['requestBody']['content'])[0]['schema']);
            foreach ($fields as $field => $sentence) {
                $this->assertNotContains($field, $body['required'], "$route $field");
                $this->assertStringContainsString($sentence, $body['properties'][$field]['description'] ?? '', "$route $field");
            }
        }
        // A search that has another way to look.
        $invoice = $this->operation('GET /api/store-manager/pos/return-sales')['parameters'][0];
        $this->assertSame(['invoice', false], [$invoice['name'], $invoice['required'] ?? false]);
        // What is required in every case stays so, and a field that is always refused is not offered.
        $request = $this->resolved(array_values($this->operation('POST /api/store-manager/product-requests')['requestBody']['content'])[0]['schema']);
        $this->assertContains('type', $request['required']);
        $this->assertSame(['addition', 'modification', 'restock'], $request['properties']['type']['enum']);
        $this->assertArrayNotHasKey('image', $request['properties']);
        $this->assertSame('array', $this->bodyFields('POST /api/admin/stores')['visit']['properties']['off']['type']);
    }

    public function test_no_rule_of_a_field_is_left_out(): void
    {
        $says = fn (string $route, string $field): string => $this->bodyFields($route)[$field]['description'] ?? '';

        // A limit of one kind of coupon is not the limit of all.
        $this->assertArrayNotHasKey('maximum', $this->bodyFields('POST /api/admin/coupons')['value']);
        $this->assertSame('From 1 to 100 for a percentage. More than 0.', $says('POST /api/admin/coupons', 'value'));
        $this->assertStringContainsString('Small and capital letters are the same here.', $says('POST /api/admin/coupons', 'code'));
        $this->assertStringNotContainsString('Small and capital', $says('PATCH /api/admin/refused-parcels/{refusal}/courier-payment', 'courier_paid'));
        $this->assertSame('At most 2 decimal places. More than 0.', $says('POST /api/online-manager/orders/{order}/ship', 'agreed_shipping_price'));
        $this->assertStringContainsString('A file of the type `jpg`, `jpeg`, `png` or `webp`.', $says('POST /api/customers/profile/photo', 'photo'));
        $this->assertSame('The `id` of one of the `stores` whose `kind` is `physical`.', $says('POST /api/admin/users', 'store_id'));
        // A check that is a function says it in its comment.
        $this->assertSame('`published`, `pending` or `rejected`.', $says('POST /api/admin/reviews/{source}/{review}/status', 'status'));
        // The words an address takes: from the route itself, and from the code behind it.
        $words = fn (string $route): array => array_column(array_column($this->operation($route)['parameters'], 'schema', 'name'), 'enum');
        $this->assertSame([['awaiting-purchase', 'reopen', 'complete', 'close']], $words('POST /api/admin/product-requests/restock/{productRequest}/{action}'));
        $this->assertSame([['public', 'vip']], $words('DELETE /api/admin/coupons/{audience}/{coupon}'));
    }

    /** @param  list<mixed>  $rules */
    #[DataProvider('rulesWithoutWords')]
    public function test_a_rule_the_page_has_no_words_for_stops_it(array $rules): void
    {
        $this->expectException(RuntimeException::class);

        FieldRules::told($rules, hasCases: false);
    }

    /** @return array<string, array{list<mixed>}> */
    public static function rulesWithoutWords(): array
    {
        return [
            'a name nobody taught it' => [['required', 'starts_with:A']],
            'a function without a comment' => [[fn () => null]],
            'a condition without a comment' => [[Rule::when(true, ['max:100'])]],
            'an object nobody taught it' => [[Rule::dimensions()]],
        ];
    }

    #[TestWith(['onTheRequest'])]
    #[TestWith(['withAValidator'])]
    #[TestWith(['inAnotherMethod'])]
    public function test_a_check_outside_a_form_request_stops_the_page(string $action): void
    {
        $this->app->useAppPath(base_path('tests/Fixtures')); // the page reads the code of the app's folder only
        $this->expectExceptionMessage('checks the request itself');

        app(RequestFields::class)->of(ChecksItsOwnRequest::class, $action);
    }

    public function test_reading_the_rules_sends_no_query_to_the_database(): void
    {
        DB::enableQueryLog();
        app(RequestFields::class)->of(PortalController::class, 'updateStore'); // a partial change reads the stored hours

        $this->assertSame([], DB::getQueryLog());
    }

    public function test_a_part_that_the_code_only_calls_an_array_is_marked_as_not_described(): void
    {
        $answer = ['content' => ['application/json' => ['schema' => [
            'type' => 'object',
            'properties' => ['id' => ['type' => 'integer'], 'withdrawal' => ['type' => 'object', 'additionalProperties' => new stdClass]],
        ]]]];

        $this->assertSame('**Not described yet:** `withdrawal`.', Schemas::openPartsOf([200 => $answer], []));
    }

    public function test_a_part_inside_a_named_shape_is_marked_as_well(): void
    {
        $answer = fn (string $shape): array => ['content' => ['application/json' => ['schema' => ['$ref' => "#/components/schemas/$shape"]]]];
        $shapes = ['Box' => ['type' => 'object', 'properties' => ['note' => [], 'inner' => ['$ref' => '#/components/schemas/Box']]]];

        $this->assertSame('**Not described yet:** `note`.', Schemas::openPartsOf([200 => $answer('Box')], $shapes));
    }

    public function test_a_resource_is_described_once_and_every_answer_points_there(): void
    {
        foreach (['GET /api/admin/transfers', 'GET /api/store-manager/transfers'] as $route) {
            $data = $this->operation($route)['responses'][200]['content']['application/json']['schema']['properties']['data'];
            $this->assertSame('#/components/schemas/StockTransferResource', $data['properties']['transfers']['items']['$ref']);
        }
        $transfer = $this->reference()['components']['schemas']['StockTransferResource'];
        $this->assertSame(['type' => 'integer'], $transfer['properties']['quantity']);
        $this->assertContains('events', $transfer['required']);
    }

    public function test_a_resource_named_in_a_comment_has_the_types_that_its_constructor_declares(): void
    {
        $line = $this->reference()['components']['schemas']['RestockLineResource']['properties'];

        $this->assertSame(['type' => 'integer'], $line['current_balance']); // given to the constructor
        $this->assertSame(['type' => ['integer', 'null']], $line['preview_quantity']); // the parent's
        $this->assertSame(['type' => 'integer'], $line['received_quantity']); // a sum of whole numbers
    }

    public function test_restorations_are_described_field_by_field(): void
    {
        foreach ($this->operations() as $route => $operation) {
            $this->assertDoesNotMatchRegularExpression('/Not described yet:.*(restoration|data\.limits)/', $operation['description'], $route);
        }
        $answer = $this->operation('GET /api/customers/restorations')['responses']['200']['content']['application/json']['schema'];
        $this->assertArrayHasKey('status', $this->resolved($answer['properties']['data']['properties']['restorations']['items'])['properties']);
        // A list that only our code checks: the page does not guess what is in it.
        $this->assertSame(['type' => ['array', 'object']], $this->bodyFields('POST /api/customers/restorations/{restoration}/corners')['corners']);
        // Two routes share the code that refuses, and each one has its own text.
        foreach (['corners' => 'This picture is not waiting for its corners.', 'retry' => 'This picture cannot be repeated now.'] as $action => $text) {
            $this->assertStringContainsString($text, $this->operation("POST /api/customers/restorations/{restoration}/$action")['responses']['409']['description']);
        }
    }

    public function test_known_refusals_come_from_the_code(): void
    {
        $checkout = $this->operation('POST /api/customers/checkout')['responses'];
        $this->assertStringContainsString('The requested quantity is unavailable for some products.', $checkout['409']['description']);
        $this->assertSame(['insufficient_stock'], array_intersect(['insufficient_stock'], $checkout['409']['content']['application/json']['schema']['properties']['code']['examples']));
        foreach (['401', '403', '419', '422'] as $status) {
            $this->assertArrayHasKey($status, $checkout);
        }
        // A text that a helper gets from its caller.
        $this->assertStringContainsString('Only a transfer awaiting its sender can be cancelled.',
            $this->operation('POST /api/admin/transfers/{transfer}/cancel')['responses']['409']['description']);
        // The text of a field that a service finds wrong.
        $this->assertStringContainsString('Invalid or unavailable coupon.', $this->operation('PUT /api/store-manager/pos/draft/coupon')['responses']['422']['description']);
        $this->assertStringContainsString('The order must list every category exactly once.', $this->operation('PUT /api/admin/categories/reorder')['responses']['422']['description']);
        // A session cookie together with a token.
        $this->assertStringContainsString('Ambiguous credentials.', $checkout['403']['description']);
        // The rate limit in front of a route.
        $this->assertArrayHasKey('429', $this->operation('POST /api/customers/login')['responses']);
        // Fields that only some refusals have: put together from parts, or written by a form request.
        $keys = fn (string $route): array => array_keys($this->operation($route)['responses']['422']['content']['application/json']['schema']['properties']);
        $this->assertEqualsCanonicalizing(['message', 'errors', 'code', 'max_quantity', 'data'], $keys('POST /api/customers/checkout'));
        $this->assertContains('error_codes', $keys('POST /api/customers/register'));
        $this->assertContains('global_order_limit', $keys('PUT /api/admin/products/{product}'));
        // Reading needs no CSRF token.
        $this->assertArrayNotHasKey('419', $this->operation('GET /api/customers/orders')['responses']);
    }

    public function test_assistant_failures_show_both_codes_on_both_message_routes(): void
    {
        foreach (['POST /api/chat', 'POST /api/customers/chat'] as $route) {
            $schema = $this->operation($route)['responses']['503']['content']['application/json']['schema'];
            $this->assertEqualsCanonicalizing(['assistant_retry', 'assistant_unavailable'], $schema['properties']['error_code']['examples'] ?? [], $route);
        }
    }

    public function test_a_list_keeps_its_fields_whatever_was_read_before_it(): void
    {
        $answer = $this->operation('GET /api/admin/stores')['responses']['200']['content']['application/json']['schema'];
        $store = $this->resolved($answer['properties']['data']['properties']['stores']['items']);

        $this->assertArrayHasKey('name', $store['properties']);
    }

    public function test_a_migration_makes_the_page_read_the_columns_again(): void
    {
        $before = app(ReferencePage::class)->version();
        $this->assertSame($before, app(ReferencePage::class)->version());
        DB::table('migrations')->insert(['migration' => '2099_01_01_000000_add_a_column', 'batch' => 2]);

        $this->assertNotSame($before, app(ReferencePage::class)->version());
    }

    public function test_making_the_document_sets_no_time_limit_for_the_tests_after_it(): void
    {
        $this->reference();

        $this->assertSame('0', ini_get('max_execution_time'));
    }

    public function test_the_document_follows_the_openapi_standard(): void
    {
        $validator = new Validator;
        // The official schema, unchanged. Its one dynamic reference points into `$defs`, and the validator looks
        // for the anchor only at the top of a schema (opis/json-schema, RecursiveRefKeyword).
        $validator->parser()->setOption('allowDefaults', false); // it would write them into the document
        $validator->resolver()->registerRaw(str_replace('"$dynamicRef": "#meta"', '"$ref": "#/$defs/schema"',
            (string) file_get_contents(base_path('tests/Fixtures/openapi-3.1-schema.json'))));
        $result = $validator->validate(json_decode($this->openapi()), 'https://spec.openapis.org/oas/3.1/schema/2025-09-15');

        $this->assertTrue($result->isValid(), $result->isValid() ? '' : json_encode((new ErrorFormatter)->format($result->error()), JSON_PRETTY_PRINT));

        $ids = array_column(iterator_to_array($this->operations()), 'operationId');
        $this->assertSame($ids, array_values(array_unique($ids)));
        $references = [];
        $document = $this->reference();
        array_walk_recursive($document, function (mixed $value, int|string $key) use (&$references): void {
            if ($key === '$ref') {
                $references[$value] = true;
            }
        });
        foreach (array_keys($references) as $reference) {
            $this->assertNotNull(data_get($this->reference(), str_replace('/', '.', substr($reference, 2))), "$reference is missing.");
        }
    }

    public function test_the_document_holds_no_key_no_real_address_and_no_path_of_this_machine(): void
    {
        $document = $this->openapi();

        // Each message names the value only: a failed assertStringNotContainsString() prints it (PHPUnit's StringContains::toString()).
        foreach (['the project folder' => base_path(), 'the home folder' => getenv('HOME'), 'APP_KEY' => config('app.key')] as $name => $value) {
            $this->assertNotEmpty($value, $name);
            $this->assertFalse(str_contains($document, $value), "The document holds $name.");
        }
        preg_match_all('/[\w.+-]+@[\w-]+(\.[\w-]+)+/', $document, $addresses);
        $this->assertSame([], array_values(array_filter($addresses[0], fn (string $address): bool => ! preg_match('/@example\.(com|org|net)$/', $address))));
        foreach (['services', 'mail', 'broadcasting', 'database'] as $file) {
            foreach (collect(config($file))->dot() as $name => $value) {
                if (is_string($value) && strlen($value) > 7 && preg_match('/(key|secret|password|token|credential)/i', $name)) {
                    $this->assertFalse(str_contains($document, $value), "The value of $file.$name is in the document.");
                }
            }
        }
    }
}
