# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Damascene Art (`الفن الدمشقي`) serves four distinct roles across one unified commerce and retail-operations platform:

- **Customers and guests:** Heritage lovers, gift buyers, and art collectors seeking authentic handmade Damascene pieces. Primary launch audience is local Syrian buyers, with international collectors and the Syrian diaspora planned for later expansion. Jobs: browse and discover pieces (catalog, text search, AI visual search by craftsmanship/motif), preview pieces in a room (Scene Editor), request custom pieces, confirm orders with transparent availability and tracking, and submit return requests.
- **Physical store managers:** Branch staff operating individual retail stores. Jobs: record in-store POS sales, manage store stock and submit product requests, send and count stock transfers, receive and inspect customer returns (return visits and return promises), record vendor invoices, vendor payments, invoice discounts, and store expenses, perform treasury cash counts, and review daily financial reports.
- **Online manager:** Staff assigned to the Online store. Jobs: configure online sales sources and per-product source choices, assemble, fulfill, or cancel online orders, coordinate branch return receivables and settlements, and generate/submit marketing scenes.
- **Admin:** Central operations and brand governance. Jobs: manage the central warehouse and warehouse allowances, manage stores and user accounts, review product requests and govern shared product cards, manage coupons, oversee treasury, financial reports, and branch settlements, and approve marketing scenes for publication.

## Product Purpose

Damascene Art exists to preserve and elevate traditional Damascene craftsmanship by acting as a structured digital bridge between local Syrian artisans/branches and discerning buyers, presenting each piece as a collectible art object rather than a mass-market commodity. It began as an academic junior software engineering project and is built to evolve into a scalable production commerce and multi-branch retail-operations platform for the brand.

Success means:

- Presenting handmade heritage pieces with calm, museum-like honesty that respects the craft and the buyer.
- Keeping inventory, orders, returns, damaged goods custody, vendor accounting, and treasury balances accurate across the central warehouse, physical stores, and the online store.
- Expanding sustainable market reach for Syrian Damascene artisans locally first and internationally over time.

## Positioning

- **Catalog scope:** Damascus-style wooden boxes inlaid with mother-of-pearl as the flagship offering, expanding across authentic Damascene crafts including mosaic, silk brocade, hand-blown glass, hammered brass, and related heritage décor and gifts.
- **Core claim:** Damascene Art offers **collectible heritage art objects** ("ليست مجرد علبة خشبية… بل حكاية دمشقية محفورة في الصدف"), not mass-market accessories or discount-driven merchandise.
- **Differentiating mechanism:** Pairs calm, non-salesy museum presentation and craft-aligned AI (storytelling RAG chatbot, motif/craftsmanship visual search, taste-based recommendations, and room/marketing scene generation) with a unified four-role operational backbone covering multi-branch stock, cross-branch online return inspection, and audited treasury management.

## Operating Context

- **Multi-app web architecture:** Three Arabic-first React + Vite applications served behind a unified local gateway or individual ports (`frontend/customer-guest/` at `/`, `frontend/Admin-panel/` at `/admin/`, and `frontend/store-manager-dashboard/` at `/store/`), backed by a Laravel 13 API (`backend/`) and three Python FastAPI AI services (`ai-services/`: RAG chatbot, visual search, and marketing scene generation).
- **Launch stage:** Local Syrian multi-branch retail and online orders first; international shipping and diaspora expansion follow later. The website will provide both Arabic (primary, RTL) and English (LTR) versions.
- **Domain rituals and operational invariants** (authoritative definitions in `GLOSSARY.md` and `decisions/`):
  - Cart items remain available to other customers; stock leaves available stock at order confirmation.
  - Confirmed outgoing stock transfers hold reserved stock until the receiving location records its counted receipt.
  - Any branch can receive and inspect returns from online orders, creating branch return receivables settled between branches, the online store, and admin.
  - Damaged goods enter shared damaged inventory and stay excluded from sellable stock until repaired, inspected, and released.
  - Treasury cash counts are audit observations stored beside the calculated treasury balance without mutating it.
  - Marketing scenes publish only after approval.

## Capabilities and Constraints

- **Confirmed capabilities:**
  - Customer storefront: catalog browsing, category/text search, AI visual search, Scene Editor, wishlist, custom order requests, cart, checkout, order confirmation/tracking, customer reviews, return requests, and AI chatbot.
  - Store-manager & online-manager dashboard: role-scoped navigation for in-store POS sales, store stock and product requests, stock transfers, return visits/inspections/promises, vendor invoices/payments/discounts, store expenses, treasury cash counts, daily financial reports, online sales sources, online order fulfillment, branch settlements, and marketing scene generation.
  - Admin panel: central warehouse and warehouse allowances, store and user management, shared product card governance and product request review, order/review/coupon management, branch settlements, treasury and financial reporting, analytics, and marketing scene approval.
- **Canonical terminology:** All UI copy, specs, and code follow `GLOSSARY.md` (for example: *Vendor* rather than Supplier/Merchant; *Vendor invoice* rather than Purchase order/Bill; *Shared product card*, *Product request*, *Stock transfer*, *Return visit*, *Return promise*, *Warehouse allowance*, *Treasury movement*).
- **Localization:** Arabic-first with a confirmed English version of the website (RTL for Arabic, LTR for English).
- **Copy constraints:** Arabic-first UI with English support; customer-facing UI, marketing copy, and emails use commas, colons, or parentheses instead of em dashes, and render formatted Markdown rather than raw syntax.
- **Explicitly undecided product facts:**
  - Production payment gateways and online checkout payment methods beyond local/demo flows.
  - Domestic and international shipping carriers, packaging tiers, and shipping fee schedules.
  - Commercial launch pricing schedule and formal warranty/aftercare policies.
  - Whether the English version covers the customer storefront only or also the admin and store-manager dashboards, and its rollout timing.

## Brand Commitments

- **Name:** `الفن الدمشقي` / `Damascene Art`.
- **Voice and tone** (from `docs/01-brand-identity.md`): Calm, confident, descriptive, storytelling-led, and non-salesy. Focus on craftsmanship, heritage, and materials rather than deals or urgency.
- **Hard voice guardrails:** Avoid hard-selling CTAs ("Buy now!", "Hurry!"), default FOMO prompts ("Last chance!"), loud superlatives, price-war framing, and constant discount promotion.
- **Product presentation integrity:** The handcrafted piece is always the hero; preserve accurate geometry, proportions, and inlay/craft patterns; treat slight handmade uniqueness as an authentic attribute rather than a defect; avoid fantasy or cinematic distortion.
- **AI alignment:** Chatbot stays calm, informative, and respectful; visual search matches craftsmanship patterns and motifs rather than "cheap alternatives"; recommendations are taste-based rather than pure discount/bestseller hype.
- **Authoritative references:** `docs/01-brand-identity.md`, `GLOSSARY.md`, and `decisions/`.

## Evidence on Hand

- **Available in repository:**
  - Project overview and motivation: `docs/00-project-overview.md`, `docs/requirements/problem-statement.md`.
  - Brand identity guide: `docs/01-brand-identity.md`.
  - Domain glossary and ADRs: `GLOSSARY.md`, `decisions/0001-*.md` through `decisions/0013-*.md`.
  - Functional/non-functional requirements and API reference: `docs/requirements/`, `docs/api.md`.
  - Approved operational UI reference prototypes: `docs/design-references/approved/`.
  - Seeded demo catalog and fixtures: `backend/database/seeders/`, `frontend/customer-guest/src/data/index.js`.
- **Explicitly absent (future work must NOT fabricate as real proof):**
  - All current catalog items, prices, ratings, customer reviews, and storefront testimonials (including the placeholder entries in `frontend/customer-guest/src/data/index.js`) are demo data only.
  - No verified real customer testimonials, press coverage, named artisan case studies, live commercial metrics, or production studio photography are committed yet.

## Product Principles

1. **Craft before commerce:** Present every piece as a collectible heritage art object with honest specifications and story; never trade authenticity for urgency or discount noise.
2. **Honest proof only:** Keep demo fixtures clearly separate from verified real-world evidence; never invent testimonials, ratings, artisan stories, or commercial metrics.
3. **One domain truth across all four roles:** Customers, physical store managers, the online manager, and admins operate on the same inventory, order, return, and treasury facts expressed in canonical `GLOSSARY.md` terms.
4. **Operational accountability by design:** Stock reservations, return inspections, damaged-goods custody, and treasury cash counts preserve an auditable record of physical reality without silent mutation.
5. **Local operational readiness with international headroom:** Deliver reliable Arabic-first Syrian multi-branch and online commerce while keeping the website cleanly bilingual (Arabic RTL and English LTR) for international collectors.

## Accessibility & Inclusion

- **Language and direction:** Arabic-first RTL interface (`lang="ar" dir="rtl"`) with a confirmed English LTR version (`lang="en" dir="ltr"`) of the website; author layouts with logical CSS properties (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`) so both directions hold cleanly.
- **Responsive baseline (MVP):** Mobile, tablet, and desktop layouts are mandatory per `docs/requirements/mvp-nfr-priorities.md`.
- **Accessibility roadmap:** Maintain semantic headings, skip links, keyboard-accessible controls, and clear loading/error/empty states now; full WCAG 2.1 AA compliance is targeted for Phase 2 (Post-MVP).
