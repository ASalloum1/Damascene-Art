# #272 staff orders: preview seeds

Prototype-only data for reviewing the #272 staff-orders and returns screens on branch
`prototype/272-staff-orders`. These scripts go through the real services (cart, checkout,
allocator, returns), not frontend mock data. Never run them against a real database: each one
refuses a path inside this repository, a file that is not `.sqlite`, and any environment other
than `testing`.

| Script | Adds |
| --- | --- |
| `round4.php` | Returns, damage, parcels and drafts for `manager1`, online orders and return requests for `online.manager`, fulfilment tasks. Run first. |
| `round7.php` | Optional. One order with two products from two sources (warehouse plus Downtown). |
| `round8.php` | One online order with five products, two of them split across sources. Prints `multi_source=<id>`. |

## Run

The store-manager E2E stack serves both apps on one port. Use a fresh database path outside
the checkout:

```sh
db=/tmp/272-preview/owner.sqlite; mkdir -p /tmp/272-preview
cd frontend/store-manager-dashboard
PORT=5398 E2E_STANDALONE=false E2E_DATABASE_PATH="$db" node scripts/e2e-stack.js &
curl -fsS --retry 90 --retry-delay 2 --retry-connrefused http://127.0.0.1:5398/__e2e/ready
cd ../../backend
php ../docs/design-references/approved/staff-orders-272/preview-seeds/round4.php "$db"
php ../docs/design-references/approved/staff-orders-272/preview-seeds/round8.php "$db"
```

The stack has no hot reload: restart it after a code change. Sign in at
`http://127.0.0.1:5398/staff/login` with the seeded staff accounts (`admin`, `manager1`,
`online.manager` at `example.com`, password `password123`).
