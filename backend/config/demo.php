<?php

return [
    /*
     * The folder of the owner's product photos, which `php artisan demo:build` reads (#420). The
     * repository is public, so the photos stay outside it. database/demo/products.php names each photo by
     * its path in this folder.
     */
    'photos_path' => env('DEMO_PHOTOS_PATH', ($_SERVER['HOME'] ?? '').'/.local/share/damascene-art/brand-assets/product-photos'),
];
