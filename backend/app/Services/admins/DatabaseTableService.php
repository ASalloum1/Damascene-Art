<?php

namespace App\Services\admins;

use App\Jobs\SyncProductSearch;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Database\Schema\ColumnDefinition;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

class DatabaseTableService
{
    /**
     * @var array<int, string>
     */
    private const INSERT_TABLE_BLOCKLIST = [
        'admins',
        'cache',
        'cache_locks',
        'failed_jobs',
        'job_batches',
        'jobs',
        'migrations',
        'one_time_links',
        'password_reset_tokens',
        'personal_access_tokens',
        'restoration_days',
        'restoration_line',
        'restorations',
        'users',
    ];

    /** Only the customer sees anything of their restorations (#414). The tables are named, their rows are not shown. */
    private const PRIVATE_TABLES = ['restorations', 'restoration_days', 'restoration_line'];

    /**
     * @param  array{
     *     table_name: string,
     *     columns: array<int, array{name: string, type: string, nullable?: bool, unique?: bool, length?: int, precision?: int, scale?: int}>,
     *     timestamps?: bool
     * }  $data
     * @return array{
     *     table_name: string,
     *     columns: array<int, string>,
     *     rows: array<int, array<string, mixed>>
     * }
     */
    public function createTable(array $data): array
    {
        $tableName = $data['table_name'];
        $columns = $data['columns'];
        $timestamps = (bool) ($data['timestamps'] ?? true);

        Schema::create($tableName, function (Blueprint $table) use ($columns, $timestamps): void {
            $table->id();

            foreach ($columns as $column) {
                $columnDefinition = $this->addColumn($table, $column);

                if (! empty($column['nullable'])) {
                    $columnDefinition->nullable();
                }

                if (! empty($column['unique'])) {
                    $columnDefinition->unique();
                }
            }

            if ($timestamps) {
                $table->timestamps();
            }
        });

        return [
            'table_name' => $tableName,
            'columns' => Schema::getColumnListing($tableName),
            'rows' => [],
        ];
    }

    /**
     * @param  array{table_name: string, data: array<string, mixed>}  $data
     * @return array{table_name: string, row: array<string, mixed>}
     */
    public function insertRow(array $data): array
    {
        $tableName = $data['table_name'];
        $row = $this->prepareInsertPayload($tableName, $data['data']);

        $insertedId = DB::table($tableName)->insertGetId($row);
        if (in_array($tableName, ['products', 'categories'], true)) {
            SyncProductSearch::whenConfigured();
        }

        $insertedRow = DB::table($tableName)
            ->where('id', $insertedId)
            ->first();

        return [
            'table_name' => $tableName,
            'row' => $insertedRow ? (array) $insertedRow : ['id' => $insertedId] + $row,
        ];
    }

    /**
     * @return array{table_names: array<int, string>, tables: array<string, array<int, array<string, mixed>>>}
     */
    public function allTablesWithContent(): array
    {
        $tables = [];

        foreach (Schema::getTableListing() as $rawTableName) {
            $tableName = $this->normalizeTableName((string) $rawTableName);

            if (in_array($tableName, self::PRIVATE_TABLES, true)) {
                $tables[$tableName] = [];

                continue;
            }
            $tables[$tableName] = DB::table($rawTableName)
                ->get()
                ->map(fn (object $row): array => array_filter(
                    (array) $row,
                    fn (string $columnName): bool => ! $this->isSecretColumn($columnName),
                    ARRAY_FILTER_USE_KEY,
                ))
                ->all();
        }

        $tableNames = collect(array_keys($tables))
            ->sort()
            ->values()
            ->all();

        return [
            'table_names' => $tableNames,
            'tables' => $tables,
        ];
    }

    /**
     * @return array<int, string>
     */
    public function allowedInsertTables(): array
    {
        return collect(Schema::getTableListing())
            ->map(fn ($tableName) => $this->normalizeTableName((string) $tableName))
            ->reject(fn (string $tableName): bool => in_array($tableName, self::INSERT_TABLE_BLOCKLIST, true))
            ->sort()
            ->values()
            ->all();
    }

    public function isInsertTableAllowed(string $tableName): bool
    {
        return in_array($tableName, $this->allowedInsertTables(), true);
    }

    /**
     * @return array<int, string>
     */
    public function allowedInsertColumns(string $tableName): array
    {
        if (! Schema::hasTable($tableName)) {
            return [];
        }

        return collect(Schema::getColumnListing($tableName))
            ->reject(fn (string $columnName): bool => in_array($columnName, ['id', 'created_at', 'updated_at'], true))
            ->values()
            ->all();
    }

    /**
     * Password and token columns (password, remember_token, token, token_hash, ...)
     * are never returned, whatever the table.
     */
    private function isSecretColumn(string $columnName): bool
    {
        $columnName = strtolower($columnName);

        return str_contains($columnName, 'password')
            || in_array($columnName, ['token', 'token_hash'], true)
            || str_ends_with($columnName, '_token');
    }

    private function normalizeTableName(string $tableName): string
    {
        return Str::contains($tableName, '.')
            ? Str::afterLast($tableName, '.')
            : $tableName;
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function prepareInsertPayload(string $tableName, array $data): array
    {
        $payload = [];

        foreach ($data as $columnName => $value) {
            $payload[$columnName] = is_array($value) ? json_encode($value) : $value;
        }

        $now = now();

        if (Schema::hasColumn($tableName, 'created_at') && ! array_key_exists('created_at', $payload)) {
            $payload['created_at'] = $now;
        }

        if (Schema::hasColumn($tableName, 'updated_at') && ! array_key_exists('updated_at', $payload)) {
            $payload['updated_at'] = $now;
        }

        return $payload;
    }

    /**
     * @param  array{name: string, type: string, length?: int, precision?: int, scale?: int}  $column
     */
    private function addColumn(Blueprint $table, array $column): ColumnDefinition
    {
        return match ($column['type']) {
            'string' => $table->string($column['name'], (int) ($column['length'] ?? 255)),
            'text' => $table->text($column['name']),
            'integer' => $table->integer($column['name']),
            'big_integer' => $table->bigInteger($column['name']),
            'boolean' => $table->boolean($column['name']),
            'decimal' => $table->decimal(
                $column['name'],
                (int) ($column['precision'] ?? 12),
                (int) ($column['scale'] ?? 2),
            ),
            'date' => $table->date($column['name']),
            'date_time' => $table->dateTime($column['name']),
            'timestamp' => $table->timestamp($column['name']),
            'json' => $table->json($column['name']),
        };
    }
}
