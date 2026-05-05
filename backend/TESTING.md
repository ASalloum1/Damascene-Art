# Backend Testing Guide

This backend now has three test layers for the website APIs:

- Unit tests for pure support logic
- API tests for access rules and route behavior
- System tests for the full customer to admin to store-manager flow

## Added Test Files

- [tests/Unit/Support/ApiPresenterTest.php](/Users/yazanmaksoud/Damascene-junior-backend/backend/damascene-art-junior/tests/Unit/Support/ApiPresenterTest.php)
- [tests/Feature/Api/ApiAccessMatrixTest.php](/Users/yazanmaksoud/Damascene-junior-backend/backend/damascene-art-junior/tests/Feature/Api/ApiAccessMatrixTest.php)
- [tests/Feature/System/WholeSystemFlowTest.php](/Users/yazanmaksoud/Damascene-junior-backend/backend/damascene-art-junior/tests/Feature/System/WholeSystemFlowTest.php)
- Shared fixtures: [tests/Concerns/CreatesPortalFixtures.php](/Users/yazanmaksoud/Damascene-junior-backend/backend/damascene-art-junior/tests/Concerns/CreatesPortalFixtures.php)

## What Each Layer Covers

### Unit

`ApiPresenterTest` covers:

- status normalization
- Arabic label mapping
- fallback order number generation
- shipping payload normalization
- tracking step generation

### API

`ApiAccessMatrixTest` covers:

- public customer catalog routes
- protected route authentication requirements
- actor middleware boundaries between `customers`, `admin`, and `store-manager`
- successful access for the correct actor type

### System

`WholeSystemFlowTest` covers one end-to-end backend scenario:

1. Customer registration and login
2. Public category and product browsing
3. Add to cart
4. Checkout and order creation
5. Customer contact message
6. Customer special order
7. Admin order, message, and notification visibility
8. Store manager order, message, and notification visibility

## Run Commands

Run one layer at a time from `backend/damascene-art-junior`:

```bash
php artisan test tests/Unit/Support/ApiPresenterTest.php
php artisan test tests/Feature/Api/ApiAccessMatrixTest.php
php artisan test tests/Feature/System/WholeSystemFlowTest.php
```

Run grouped suites:

```bash
php artisan test --testsuite=Unit
php artisan test --testsuite=Feature
```

Run everything:

```bash
php artisan test
```

## Notes

- The test environment uses in-memory SQLite from `phpunit.xml`.
- `RefreshDatabase` is enabled in the new feature tests, so every test starts from a clean schema.
- The system test exercises real HTTP API calls, including `/api/login`, instead of bypassing auth.
