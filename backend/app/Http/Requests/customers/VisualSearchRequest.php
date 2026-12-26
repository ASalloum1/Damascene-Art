<?php

namespace App\Http\Requests\customers;

use App\Http\Controllers\customers\VisualSearchController;
use App\Support\AiPhoto;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\UploadedFile;

class VisualSearchRequest extends FormRequest
{
    private const UNSUPPORTED_FILE_MESSAGE = 'نوع الملف غير مدعوم. اختر صورة بصيغة JPEG أو PNG أو WebP.';

    /** A photo over the limit has its own answer, before its type is checked. */
    protected function prepareForValidation(): void
    {
        $file = $this->file('file');
        if ($file instanceof UploadedFile && $this->exceedsSizeLimit($file)) {
            throw new HttpResponseException(VisualSearchController::fileTooLargeResponse());
        }
    }

    public function rules(): array
    {
        return [
            'file' => ['required', 'file', 'image', 'mimes:jpg,jpeg,png,webp'],
        ];
    }

    protected function failedValidation(Validator $validator): void
    {
        throw new HttpResponseException(response()->json([
            'code' => 'unsupported_file',
            'message' => self::UNSUPPORTED_FILE_MESSAGE,
            'errors' => $validator->errors(),
        ], 422));
    }

    private function exceedsSizeLimit(UploadedFile $file): bool
    {
        // PHP rejects files above upload_max_filesize before Laravel sees them.
        if (in_array($file->getError(), [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) {
            return true;
        }

        return $file->isValid() && $file->getSize() > AiPhoto::MAX_KILOBYTES * 1024;
    }
}
