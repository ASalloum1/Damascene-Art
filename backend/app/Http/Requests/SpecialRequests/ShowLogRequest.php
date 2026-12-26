<?php

namespace App\Http\Requests\SpecialRequests;

use App\Support\SpecialRequestLogPeriod;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\ValidationException;

class ShowLogRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'period' => ['nullable', 'string', 'max:20'],
        ];
    }

    /** @throws ValidationException for a key that names no period, or one after the current one */
    public function period(): SpecialRequestLogPeriod
    {
        $key = $this->validated('period');
        $period = $key === null ? SpecialRequestLogPeriod::current() : SpecialRequestLogPeriod::fromKey($key);
        if ($period === null || $period->isAfterCurrent()) {
            throw ValidationException::withMessages(['period' => 'Choose a week or month up to the current one.']);
        }

        return $period;
    }
}
