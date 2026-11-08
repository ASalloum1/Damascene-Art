<?php

namespace App\Http\Requests\admins;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\Schema;

class CreateDatabaseTableRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'table_name' => ['required', 'string', 'max:64', 'regex:/^[a-z][a-z0-9_]*$/'],
            'columns' => ['required', 'array', 'min:1'],
            'columns.*.name' => ['required', 'string', 'max:64', 'regex:/^[a-z][a-z0-9_]*$/'],
            'columns.*.type' => ['required', 'string', 'in:string,text,integer,big_integer,boolean,decimal,date,date_time,timestamp,json'],
            'columns.*.nullable' => ['sometimes', 'boolean'],
            'columns.*.unique' => ['sometimes', 'boolean'],
            'columns.*.length' => ['sometimes', 'integer', 'min:1', 'max:255'],
            'columns.*.precision' => ['sometimes', 'integer', 'min:1', 'max:65'],
            'columns.*.scale' => ['sometimes', 'integer', 'min:0', 'max:30'],
            'timestamps' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'table_name.required' => 'The table name field is required.',
            'table_name.regex' => 'The table name may only contain lowercase letters, numbers, and underscores, and must start with a letter.',
            'columns.required' => 'The columns field is required.',
            'columns.min' => 'The columns field must contain at least one column.',
            'columns.*.name.required' => 'Each column must have a name.',
            'columns.*.name.regex' => 'Each column name may only contain lowercase letters, numbers, and underscores, and must start with a letter.',
            'columns.*.type.in' => 'The selected column type is not supported.',
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            $tableName = (string) $this->input('table_name', '');
            $columns = $this->input('columns', []);
            $timestamps = $this->boolean('timestamps', true);

            if ($tableName !== '' && Schema::hasTable($tableName)) {
                $validator->errors()->add('table_name', 'The table already exists.');
            }

            $columnNames = collect($columns)
                ->pluck('name')
                ->filter(fn ($name) => is_string($name) && $name !== '')
                ->all();

            if (count($columnNames) !== count(array_unique($columnNames))) {
                $validator->errors()->add('columns', 'Column names must be unique.');
            }

            if (in_array('id', $columnNames, true)) {
                $validator->errors()->add('columns', 'The id column is added automatically and should not be included.');
            }

            if ($timestamps && (in_array('created_at', $columnNames, true) || in_array('updated_at', $columnNames, true))) {
                $validator->errors()->add('columns', 'The created_at and updated_at columns are added automatically when timestamps is enabled.');
            }

            foreach ($columns as $index => $column) {
                if (! is_array($column)) {
                    continue;
                }

                $type = $column['type'] ?? null;

                if ($type === 'decimal') {
                    $precision = (int) ($column['precision'] ?? 12);
                    $scale = (int) ($column['scale'] ?? 2);

                    if ($scale > $precision) {
                        $validator->errors()->add("columns.$index.scale", 'The scale must be less than or equal to the precision.');
                    }
                }
            }
        });
    }

    protected function failedValidation(Validator $validator): void
    {
        throw new HttpResponseException(response()->json([
            'message' => 'Validation failed.',
            'errors' => $validator->errors(),
        ], 422));
    }
}
