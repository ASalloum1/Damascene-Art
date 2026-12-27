<?php

namespace Tests\Support;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;

/**
 * Makes the lists of a shop longer without inventing anything: every copied row is a real row again, and its links
 * point to the copies of the rows it belonged to. It reads the tables, links and unique rules from the database, so a
 * new table is copied without a line here. Only a link without a foreign key has to be named below.
 */
final class MoreRows
{
    /** The house itself: a shop does not get more branches, branch managers or settings because it has more work. */
    private const HOUSE = ['admins', 'management_treasuries', 'online_source_preferences', 'store_managers', 'stores'];

    /** Links without a foreign key, and the table of each. */
    private const LINKS = [
        'conversation_participants.last_read_message_id' => 'conversation_messages', 'in_store_sales.coupon_id' => 'coupons',
        'product_image_visual_search_outbox.product_image_id' => 'product_images', 'special_orders.restoration_id' => 'restorations',
    ];

    /** Links whose table stands in a column beside them. */
    private const NAMED_LINKS = [
        'conversations.linked_id' => 'linked_type', 'review_moderation_events.review_id' => 'review_type',
        'treasury_movement_reversals.original_source_id' => 'original_source_type', 'treasury_movements.source_id' => 'source_type',
    ];

    private const NAMES = [
        'branch_settlement' => 'branch_settlements', 'branch_settlement_event' => 'branch_settlement_events', 'customer_return' => 'customer_return_visits',
        'in_store_sale' => 'in_store_sales', 'in_store_sale_return' => 'in_store_sale_returns', 'management_treasury_deposit' => 'management_treasury_deposits',
        'management_treasury_spending' => 'management_treasury_spendings', 'site_cash_funding' => 'treasury_fundings', 'store_expense' => 'store_expenses',
        'treasury_movement_reversal' => 'treasury_movement_reversals', 'treasury_variance_adjustment' => 'treasury_variance_adjustments',
        'treasury_withdrawal' => 'treasury_withdrawals', 'vendor_invoice_payment' => 'vendor_invoice_payments',
        'order' => 'carts', 'product_review' => 'rate_feedback_products', 'return_request' => 'customer_return_requests', 'special_order' => 'special_orders',
        'product' => 'rate_feedback_products', 'store' => 'rate_feedbacks',
    ];

    /** @var list<string> the tables with rows, the house left out */
    private array $tables;

    public function __construct()
    {
        $this->tables = array_values(array_filter(
            array_diff(array_column(Schema::getTables(), 'name'), [...self::HOUSE, 'migrations']),
            fn (string $table): bool => Schema::hasColumn($table, 'id') && DB::table($table)->exists(),
        ));
    }

    /** A second shop's worth of work with customers of its own: the lists of the staff get longer. */
    public function ofEverything(): void
    {
        $this->copy($this->tables);
    }

    /** The same customers again with everything they did: their own lists get longer. */
    public function ofTheSameCustomers(): void
    {
        $this->copy(array_values(array_diff($this->tables, ['customers', 'users', 'restorations'])));
    }

    /**
     * More lines in the things that already are there, for the pages that open one of them.
     *
     * @param  list<string>  $lines
     */
    public function of(array $lines): void
    {
        $this->copy($lines);
    }

    /** @param list<string> $tables */
    private function copy(array $tables): void
    {
        $shift = [];
        foreach ($tables as $table) {
            $shift[$table] = (int) DB::table($table)->max('id');
        }
        Schema::withoutForeignKeyConstraints(function () use ($tables, $shift): void {
            foreach ($tables as $table) {
                $columns = array_column(Schema::getColumns($table), 'name');
                $values = $this->values($table, $columns, $shift);
                $names = implode(', ', array_map(fn (string $column): string => "\"{$column}\"", $columns));
                // An account belongs to a person, and only customers get more of them.
                $rows = $table === 'users' ? " and type = 'customers'" : '';
                DB::statement("insert into \"{$table}\" ({$names}) select ".implode(', ', $values)." from \"{$table}\" where id <= {$shift[$table]}{$rows}");
            }
        });
        $broken = DB::select('pragma foreign_key_check');
        if ($broken !== []) {
            throw new RuntimeException('A copied row points at nothing: '.json_encode(array_slice($broken, 0, 5)));
        }
    }

    /**
     * What stands in each column of a copy.
     *
     * @param  list<string>  $columns
     * @param  array<string, int>  $shift
     * @return array<string, string>
     */
    private function values(string $table, array $columns, array $shift): array
    {
        $values = array_combine($columns, array_map(fn (string $column): string => "\"{$column}\"", $columns));
        $moved = ['id' => true];
        $values['id'] = "id + {$shift[$table]}";
        $follow = function (string $column, string $target) use (&$values, &$moved, $shift): void {
            if (! isset($shift[$target])) {
                return;
            }
            $moved[$column] = true;
            $values[$column] = $target === 'users'
                ? "\"{$column}\" + case when exists (select 1 from users as person where person.id = \"{$column}\" and person.type = 'customers') then {$shift['users']} else 0 end"
                : "\"{$column}\" + {$shift[$target]}";
        };
        foreach (Schema::getForeignKeys($table) as $key) {
            $follow($key['columns'][0], $key['foreign_table']);
        }
        foreach (self::LINKS as $link => $target) {
            [$from, $column] = explode('.', $link);
            if ($from === $table) {
                $follow($column, $target);
            }
        }
        foreach (self::NAMED_LINKS as $link => $name) {
            [$from, $column] = explode('.', $link);
            if ($from !== $table) {
                continue;
            }
            $cases = '';
            foreach (DB::table($table)->whereNotNull($name)->distinct()->pluck($name) as $kind) {
                $target = self::NAMES[$kind] ?? throw new RuntimeException("{$table}.{$name} has the new kind {$kind}. Name its table in MoreRows.");
                $cases .= isset($shift[$target]) ? " when '{$kind}' then {$shift[$target]}" : '';
            }
            if ($cases !== '') {
                $moved[$column] = true;
                $values[$column] = "\"{$column}\" + case \"{$name}\"{$cases} else 0 end";
            }
        }
        foreach (Schema::getIndexes($table) as $index) {
            if (! $index['unique'] || array_filter($index['columns'], fn (string $column): bool => $moved[$column] ?? false) !== []) {
                continue;
            }
            $column = end($index['columns']);
            $moved[$column] = true;
            $values[$column] = str_contains(Schema::getColumnType($table, $column), 'int')
                ? "\"{$column}\" + 1000"
                : "\"{$column}\" || '-{$shift[$table]}'";
        }

        return $values;
    }
}
