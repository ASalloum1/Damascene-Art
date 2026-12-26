<?php

namespace App\Http\Requests\admins;

use App\Http\Requests\ApiFormRequest;
use App\Models\Store;
use App\Services\backoffice\BackofficeService;

/** What a new branch and an edited one share: the fields about visiting it. */
abstract class BranchDetailsRequest extends ApiFormRequest
{
    /**
     * @param  array{opens: string, closes: string}  $hours  the times a partial edit leaves as they are
     */
    protected function visitRules(array $hours): array
    {
        // Checked with the other fields, so one rejection lists every error (#368). Each time's format is its own rule.
        $order = /** `closes` is later than `opens`. */ function (string $attribute, mixed $visit, \Closure $fail) use ($hours): void {
            $time = fn (mixed $value): bool => is_string($value) && preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/', $value) === 1;
            $opens = is_array($visit) && array_key_exists('opens', $visit) ? $visit['opens'] : $hours['opens'];
            $closes = is_array($visit) && array_key_exists('closes', $visit) ? $visit['closes'] : $hours['closes'];
            if ($time($opens) && $time($closes) && $closes <= $opens) {
                $fail('visit.closes', BackofficeService::closesBeforeOpensMessage($this));
            }
        };

        return [
            'visit' => ['array:'.implode(',', Store::VISIT_FIELDS), $order],
            'visit.lat' => ['bail', 'present_with:visit.lng', 'required_with:visit.lng', 'nullable', 'numeric', 'between:-90,90'],
            'visit.lng' => ['bail', 'present_with:visit.lat', 'required_with:visit.lat', 'nullable', 'numeric', 'between:-180,180'],
            'visit.opens' => ['date_format:H:i'],
            'visit.closes' => ['date_format:H:i'],
            'visit.off' => ['bail', 'list', 'max:6', /** Different days, from 0 (Sunday) to 6. */ function ($attribute, $days, $fail) {
                $remaining = range(0, 6);
                foreach ($days as $day) {
                    if (! is_int($day) || ! isset($remaining[$day])) {
                        $fail($this->messages()['visit.off']);
                        break;
                    }
                    unset($remaining[$day]);
                }
            }],
            'visit.name_en' => ['nullable', 'string', 'max:255'],
            'visit.address_en' => ['nullable', 'string'],
            'visit.description_en' => ['nullable', 'string'],
        ];
    }

    public function messages(): array
    {
        $ar = $this->getPreferredLanguage(['en', 'ar']) === 'ar';

        return [
            'visit.array' => $ar ? 'تحقق من بيانات زيارة الفرع.' : 'Check the branch visit fields.',
            'visit.lat' => $ar ? 'أدخل خط العرض بين -90 و90 مع خط الطول.' : 'Enter latitude from -90 to 90 with longitude.',
            'visit.lng' => $ar ? 'أدخل خط الطول بين -180 و180 مع خط العرض.' : 'Enter longitude from -180 to 180 with latitude.',
            'visit.opens' => $ar ? 'حدّد وقت فتح صالحاً.' : 'Enter a valid opening time.',
            'visit.closes' => $ar ? 'حدّد وقت إغلاق صالحاً.' : 'Enter a valid closing time.',
            'visit.off' => $ar ? 'اختر أيام عطلة مختلفة واترك يوم عمل واحداً على الأقل.' : 'Choose distinct weekdays and keep at least one working day.',
            'visit.name_en' => $ar ? 'أدخل اسماً لا يتجاوز 255 حرفاً.' : 'Enter a name of up to 255 characters.',
            'visit.address_en' => $ar ? 'أدخل العنوان كنص.' : 'Enter the address as text.',
            'visit.description_en' => $ar ? 'أدخل الوصف كنص.' : 'Enter the description as text.',
        ];
    }
}
