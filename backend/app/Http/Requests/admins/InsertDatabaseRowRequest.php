<?php

namespace App\Http\Requests\admins;

use App\Services\admins\DatabaseTableService;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;

class InsertDatabaseRowRequest extends FormRequest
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
            'data' => ['required', 'array', 'min:1'],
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
            'data.required' => 'The data field is required.',
            'data.min' => 'The data field must contain at least one column value.',
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            $tableService = app(DatabaseTableService::class);
            $tableName = (string) $this->input('table_name', '');
            $payload = $this->input('data', []);

            if ($tableName === '') {
                return;
            }

            if (! $tableService->isInsertTableAllowed($tableName)) {
                $validator->errors()->add('table_name', 'The selected table is not allowed for admin inserts.');

                return;
            }

            if (! is_array($payload) || $payload === []) {
                return;
            }

            $allowedColumns = $tableService->allowedInsertColumns($tableName);

            if ($allowedColumns === []) {
                $validator->errors()->add('table_name', 'This table does not have any insertable columns.');

                return;
            }

            foreach (array_keys($payload) as $columnName) {
                if (! is_string($columnName) || ! in_array($columnName, $allowedColumns, true)) {
                    $validator->errors()->add("data.$columnName", 'This column is not allowed for inserts on the selected table.');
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
