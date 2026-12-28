<?php

namespace App\Http\Controllers\shared;

use App\Http\Controllers\Controller;
use App\Services\shared\SmallProductPhotos;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/** The web server asks for a small copy of a product photo here as long as its file is not there yet. */
class SmallProductPhotoController extends Controller
{
    public function __invoke(SmallProductPhotos $photos, string $name): BinaryFileResponse
    {
        return response()->file($photos->make($name) ?? abort(404));
    }
}
