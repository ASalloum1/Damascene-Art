<?php

use App\Http\Controllers\shared\SmallProductPhotoController;
use App\Services\shared\SmallProductPhotos;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

// A public file like the photo itself: no session and no cookie.
Route::get('storage/'.SmallProductPhotos::FOLDER.'{name}', SmallProductPhotoController::class)->where('name', SmallProductPhotos::COPY)->withoutMiddleware('web');
