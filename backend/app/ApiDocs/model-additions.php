<?php

/*
 * Fields that an answer adds to a model while it runs (`setAttribute`, loaded relations), so they are
 * not in its table, and `null` for a column that every answer hides (`makeHidden`).
 * MainRoutesTest fails when a main answer has a field that is neither here nor there.
 */

$model = fn (string $name): array => ['$ref' => "#/components/schemas/$name"];
$list = fn (string $name): array => ['type' => 'array', 'items' => ['$ref' => "#/components/schemas/$name"]];

return [
    // CartPricingService::presentCartQuote()
    'Cart' => [
        'product_carts' => $list('ProductCart'),
        'shipping' => ['type' => 'null', 'description' => 'A cart has no shipping before the order is placed.'],
        'price_review_required' => ['type' => 'boolean', 'description' => 'A price changed since the customer added the product, so checkout asks to accept it.'],
        'price_review_token' => ['type' => 'string', 'description' => 'Sent back with the checkout to accept exactly these prices.'],
    ],
    // CartPricingService::buildQuote() and ProductService::presentCartLines()
    'ProductCart' => [
        'product' => ['anyOf' => [$model('Product'), ['type' => 'null']]],
        'current_unit_price' => ['type' => 'number'],
        'current_sum_price' => ['type' => 'number'],
        'price_changed' => ['type' => 'boolean'],
        'in_stock' => ['type' => 'boolean'],
        'quantity_available' => ['type' => 'boolean', 'description' => 'Whether the wanted count can be bought now.'],
        'max_quantity' => ['type' => 'integer'],
        'customer_visible' => ['type' => 'boolean'],
        'product_snapshot' => null,
        'allocations' => ['type' => 'array', 'maxItems' => 0, 'items' => ['type' => 'null'], 'description' => 'Empty before the order is placed.'],
    ],
    // ProductService
    'Product' => [
        'category' => ['anyOf' => [$model('Category'), ['type' => 'null']]],
        'product_images' => $list('ProductImage'),
        'amount' => null,
        'in_stock' => ['type' => 'boolean'],
        'max_quantity' => ['type' => 'integer'],
    ],
    // The pictures of a product, which only ever come with it
    'ProductImage' => [
        'id' => ['type' => 'integer'],
        'product_id' => ['type' => 'integer'],
        'image_path' => ['type' => 'string'],
        'source' => ['type' => 'string'],
        'source_product_request_id' => ['type' => ['integer', 'null']],
        'source_marketing_scene_draft_id' => ['type' => ['string', 'null'], 'format' => 'uuid'],
        'publication_key' => ['type' => ['string', 'null']],
        'created_by_user_id' => ['type' => ['integer', 'null']],
        'approved_by_user_id' => ['type' => ['integer', 'null']],
        'sort_order' => ['type' => 'integer'],
        'is_primary' => ['type' => 'boolean'],
        'created_at' => ['type' => ['string', 'null'], 'format' => 'date-time'],
        'updated_at' => ['type' => ['string', 'null'], 'format' => 'date-time'],
    ],
    // CategoryService
    'Category' => [
        'products_count' => ['type' => 'integer'],
    ],
    // WishListService
    'WishList' => [
        'product' => $model('Product'),
    ],
    // StoreManagerService::create()
    'StoreManager' => [
        'user' => $model('User'),
    ],
    'User' => [
        'id' => ['type' => 'integer'],
        'first_name' => ['type' => 'string'],
        'last_name' => ['type' => ['string', 'null']],
        'email' => ['type' => 'string'],
        'phone' => ['type' => ['string', 'null']],
        'address' => ['type' => ['string', 'null']],
        'type' => ['type' => 'string'],
        'status' => ['type' => 'string'],
        'profile_photo_path' => ['type' => ['string', 'null']],
        'last_active_at' => ['type' => ['string', 'null'], 'format' => 'date-time'],
        'activated_at' => ['type' => ['string', 'null'], 'format' => 'date-time'],
        'created_at' => ['type' => ['string', 'null'], 'format' => 'date-time'],
        'updated_at' => ['type' => ['string', 'null'], 'format' => 'date-time'],
    ],
];
