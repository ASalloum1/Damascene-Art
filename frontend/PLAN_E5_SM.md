# Plan: E5-SM (Comms Cluster)

> Plan-only deliverable. No code changes in this pass.
> Scope: store-manager-dashboard `pages/OrdersPage`, `pages/NotificationsPage`, `pages/MessagesPage`, `pages/ReviewsPage`.
> Audit refs: `AUDIT_STORE_MANAGER.md` sections 2.4, 2.7, 2.8, 2.9 + Part B #6 and #8.

---

## Skills consulted

- **impeccable** — applied for: side-stripe ban (`.replyInfoBlock`), no-animate-layout-properties rule (`min-height` ban on `.replyArea`), ≤250ms motion ceiling, focus-visible everywhere, RTL logical properties throughout.
- **frontend-design** — applied for: 2-pane email-client IA (MessagesPage), staggered list entrance via CSS variable index, hover quality lift (`translateX(-4px)` + `var(--glow-gold)`), sentiment-weighted ordering decoration with section badge, 4-step Lucide-iconed timeline.
- **vercel-react-best-practices** — applied to MessagesPage rebuild: `useMemo` for filtered list, `useState` initializer functions for the local copy of `mockMessages`, ref for scroll-to-top on selection change, no inline objects re-created per render where avoidable.

> `chrome-devtools-mcp:a11y-debugging` was *consulted as guidance* for the keyboard-activation decision in NotificationsPage but no browser session is required for the plan stage.

---

## Dependencies on E1-SM

Two of E1-SM's deliverables block items in this plan. **All E5-SM work that depends on them is gated behind that PR landing.**

| Dependency | Used by | Status today |
|---|---|---|
| `components/ui/StatCard.jsx` (JSX wrapper for the existing `StatCard.module.css`) | A.4 ReviewsPage | **Missing** — only `.module.css` ships; `components/StatCard.jsx` (legacy) exists in `components/`. |
| `components/ui/Timeline.jsx` (JSX wrapper for `Timeline.module.css`) | B.6 Order timeline | **Missing** — only `.module.css` ships at `components/ui/Timeline.module.css`. |
| `components/ui/TextArea.jsx` (JSX wrapper for the existing `TextArea.module.css`) | A.3.4 reply UI | **Missing** in store-manager-dashboard. Admin's `Messages.jsx` imports it — store-manager has the CSS module but no JSX. ReviewsPage currently inlines a raw `<textarea>` against `textareaStyles` to work around it. |
| Legacy-vs-ui Button/Badge policy decision | A.4 ReviewsPage | Open question owned by E1-SM. ReviewsPage currently mixes both. |

> `components/ui/Badge.jsx` and `components/ui/Button.jsx` already exist (verified via Glob), so the Badge/Button swap on ReviewsPage is unblocked.

If E1-SM ships partial: A.1, A.2, A.3 (less the TextArea wrapper — fall back to a raw `<textarea>` against `TextArea.module.css` as ReviewsPage already does), and A.4's side-stripe + sentiment work proceed. Only the StatCard swap and Timeline JSX remain blocked.

---

# [PART A]

## A.1 OrdersPage RTL sweep + page-bg cleanup + drop fake `selectable`

### File: `pages/OrdersPage.module.css`

| Line(s) today | Change |
|---|---|
| `5–6` | `background-color: var(--color-cream); min-height: 100vh;` on `.page` — **delete both lines**. Layout (`App.module.css:21–27`) already owns `background: var(--color-cream)` and `min-height: 100%`. |
| `107` | `padding-bottom: var(--space-2);` on `.sectionTitle` → `padding-block-end: var(--space-2);` |
| `108` | `border-bottom: 2px solid var(--color-gold-light);` on `.sectionTitle` → `border-block-end: 2px solid var(--color-gold-light);` |
| `152` | `border-bottom: 1px solid var(--color-cream-dark);` on `.tableHeader` → `border-block-end: 1px solid var(--color-cream-dark);` |
| `159` | `border-bottom: 1px solid var(--color-cream);` on `.tableRow` → `border-block-end: 1px solid var(--color-cream);` |
| `165` | `border-bottom: none;` on `.tableRow:last-child` → `border-block-end: none;` |
| `187` | `border-top: 2px solid var(--color-gold);` on `.totalRow` → `border-block-start: 2px solid var(--color-gold);` |
| `220` (under `@media (max-width: 768px)`) | `.tableCard { margin: 0 -1rem; border-radius: 0; }` — change `margin` to `margin-inline: calc(var(--space-4) * -1); margin-block: 0;` (same 16px value at default token scale, but logical and tokenised). The `border-radius: 0` stays — that's a deliberate edge-bleed at narrow widths. |

### File: `pages/OrdersPage.jsx`

| Line(s) today | Change |
|---|---|
| `28` | `const EMPTY_SELECTION = []` — **delete** if unused after the next edit. Verified in JSX: only consumed at `:243`. |
| `29` | `const NOOP = () => {}` — **delete** if unused after the next edit. Verified in JSX: only consumed at `:244`. |
| `242–244` | On `<DataTable>`: drop `selectable`, `selected={EMPTY_SELECTION}`, `onSelectChange={NOOP}`. The audit (2.4 row at `:243`) calls this fake. DataTable's `selectable` prop default is `false`; without it the checkbox column is omitted (verified `DataTable.jsx:31`). |

### A.1 verification

After this edit, OrdersPage page bg is owned solely by the layout, all borders/paddings flip correctly under `[dir='ltr']`, the negative margin is tokenised + logical, and the orders table no longer ships an unwired checkbox column.

---

## A.2 NotificationsPage a11y + hover lift + `--item-index` cleanup

### Decision: keyboard-activation approach

**Use `<button type="button">` (not `tabIndex={0}` + `onKeyDown`).**

Justification:
1. The `<div role="listitem">` is purely a click target with no nested interactive children that would create nesting violations.
2. `<button>` ships native Enter/Space activation, native focus ring (which we override with `:focus-visible`), and native `aria-pressed`-compatible semantics for a "selected" state if we ever need it.
3. `tabIndex+onKeyDown` requires us to manually handle Enter, Space, and not-prevent-default-on-Space-scroll, plus we still don't get screen-reader's "button" role announcement.
4. **Layout impact = minimal** — `<button>` defaults can be overridden inside the `.notifItem` rule (already handled below).

The wrapping container should change from `<div className={styles.notifList} role="list">` to keep `role="list"` (since each child becomes a `<button>` and not a `<li>`, we can keep the explicit role; alternative is to render `<ul><li><button></button></li></ul>` for stricter semantics — recommend the latter for proper list semantics, but the button-flat option is acceptable). **Recommendation: flat `<button>` children directly in the `role="list"` div with each button getting `role="listitem"` explicitly.** This matches admin's Messages pattern (`Admin-panel/src/pages/admin/Messages.jsx:151–187`).

### Audit of CSS rules currently targeting `.notifItem` (verifies button conversion)

Every `.notifItem` rule in `NotificationsPage.module.css` and what happens after `<div>` → `<button>`:

| Rule (line) | Behavior change after div→button | Action |
|---|---|---|
| `.notifItem` `:113–127` (display/padding/etc.) | None — works on button. | Keep. |
| `.notifItem:nth-child(1..8)` `:129–136` (animation-delay) | **Replace with `--item-index`-driven delay** (per audit). See below. | Refactor. |
| `.notifItem:last-child` `:138–140` (drop bottom border) | None. | Keep. |
| `.notifItem:hover` `:142–144` (`background: var(--color-cream)`) | None — extend with audit's hover lift below. | Extend. |
| `.notifItemUnread` `:147–150` (gold inline-start border + tinted bg) | None. | Keep. |

**Button-default resets that must be added** to `.notifItem` on conversion:
```
border: none;        /* button has 1px border by default */
background: transparent;  /* button has gray bg in some UAs */
font: inherit;       /* button has UA-specific font */
color: inherit;
text-align: start;   /* button defaults to center */
cursor: pointer;     /* already there */
width: 100%;         /* button shrinks to content otherwise */
```

The `border-block-end: 1px solid var(--color-cream-dark);` already on `.notifItem` will then be the only border (was second-to-UA-button-border before we override to `border: none`), so it must be re-applied AFTER the `border: none` reset:

```
.notifItem {
  border: none;
  border-block-end: 1px solid var(--color-cream-dark);
  /* ...rest unchanged... */
}
```

### File: `pages/NotificationsPage.jsx`

| Line(s) today | Change |
|---|---|
| `178–215` | Replace outer `<div role="listitem" onClick onKeyDown? style={{'--item-index': index}}>` with `<button type="button" role="listitem" onClick={() => markRead(notif.id)} style={{'--item-index': index}}>`. Drop the implicit role since `<button>` has its own; pass `aria-label={`${notif.title} — ${notif.description}`}` for screen-reader clarity. |
| `188` (inline style) | Keep `style={{ '--item-index': index }}` — but it now wires to a CSS rule (see below). |

### File: `pages/NotificationsPage.module.css`

| Line(s) today | Change |
|---|---|
| `113–127` `.notifItem` | Add `border: none; background: transparent; font: inherit; color: inherit; text-align: start; width: 100%; cursor: pointer;` to neutralize button defaults. Then re-apply `border-block-end: 1px solid var(--color-cream-dark);` (was on `:118`). |
| `113–127` (animation) | Change `animation: fadeInUp 0.35s ease-out backwards;` to `animation: fadeInUp 0.35s ease-out backwards; animation-delay: calc(var(--item-index, 0) * 0.05s);`. |
| `129–136` `.notifItem:nth-child(1..8)` | **Delete entirely** (replaced by `--item-index` driving `animation-delay`). |
| `142–144` `.notifItem:hover` | Extend: add `box-shadow: var(--glow-gold); transform: translateX(-4px); transition: background var(--transition-fast), box-shadow var(--transition-fast), transform var(--transition-fast);`. Total motion: `--transition-fast` (≈150ms — well under 250ms). |
| (new rule) | Add `[dir='ltr'] .notifItem:hover { transform: translateX(4px); }` — LTR mirror, mirrors admin's `Notifications.module.css:140–142`. |
| (new rule) | Add `.notifItem:focus-visible { outline: none; box-shadow: var(--glow-gold), 0 0 0 2px var(--color-gold); border-radius: var(--radius-md); }`. Audit P1 — keyboard users get a visible focus ring. |
| `152–160` `.notifIconCircle` | Add `transition: transform var(--transition-fast);` |
| (new rule) | Add `.notifItem:hover .notifIconCircle { transform: scale(1.1); }` |

### A.2 verification

After this edit: `<button>`-wrapped notifications are keyboard-activatable (Enter/Space) with a visible gold focus ring, hover-lift mirrors admin's pattern with LTR mirror, the icon circle scales `1.1` on parent hover, and the entrance stagger is driven by `--item-index` instead of dead `:nth-child` rules.

---

## A.3 MessagesPage IA rebuild (longest section — sub-tasked)

### Goal

Replace the current single-list `<PageCard>` shape with admin's 2-pane `sidebar + detail` shape. Mirror admin's `Messages.jsx` structure exactly except where store-manager differences require divergence (none expected for IA).

### Scope-safety guarantees (BEFORE sub-tasks)

1. **No backend contracts change.** MessagesPage is 100% mock today (`messages` array literal at `MessagesPage.jsx:6–35`); the rebuild stays mock. Audit confirms: `MessagesPage.jsx — entire surface is mock data; no API call. Needs /api/store-manager/messages GET + send-reply POST contracts` (audit §4). That backend work is explicitly listed as "Backend follow-ups (not to fix)".
2. **No external callbacks to preserve.** MessagesPage exports a default function component with **zero props and zero parent-supplied callbacks** (verified at `MessagesPage.jsx:37`: `export function MessagesPage()`). Nothing in the parent route imports a callback prop. Therefore "preserve all current data-shape callbacks" is trivially satisfied — there are none.
3. **The mock data shape can be expanded** (add `id`, `unread`, `type`, `status`, `store`, `urgent`, `date` fields per admin's `mockMessages` shape) without breaking anything because the mock is local to the file.
4. **Dead imports to remove**: `SectionTitle`, `PageCard`, `pages.module.css` (the `pages.module.css` references like `styles.messageRow`, `styles.unread`, `styles.bold`, `styles.messageBody`, `styles.messageTopRow`, `styles.messageSender`, `styles.messageTime`, `styles.messageSubject`, `styles.messagePreview` are **already broken** — verified via Grep on `pages.module.css`: none of these classes exist in that file. So the rebuild *fixes* a silent visual regression on top of the IA upgrade).

### Sub-step list

#### A.3.1 List pane skeleton

Mirror admin file:line.

| Element | Mirror from admin | Store-manager class name |
|---|---|---|
| Outer page wrapper | `Messages.jsx:107` `<div className={styles.page} page-enter>` | `.page` |
| Page header (icon + title + subtitle) | `Messages.jsx:108–116` | `.pageHeader`, `.headerIcon`, `.pageTitle`, `.pageSubtitle` |
| 2-pane layout shell | `Messages.jsx:118` `<div className={styles.layout}>` | `.layout` (mirror `Messages.module.css:55–66`: `display: flex; gap: 0; background: var(--color-white); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); border-block-start: 3px solid transparent; overflow: hidden; flex: 1; min-height: 600px;`) |
| Sidebar | `Messages.jsx:120` `<div className={styles.sidebar}>` | `.sidebar` (mirror `Messages.module.css:75–81`) |
| Message list scroller | `Messages.jsx:140` `<div className={styles.messageList}>` | `.messageList` (mirror `Messages.module.css:94–97`) |
| Message item button | `Messages.jsx:151–187` (`<button type="button" className={styles.messageItem}>` with avatar, sender, time, subject, preview, store, unread dot, urgent badge) | `.messageItem`, `.msgItemTop`, `.msgItemInfo`, `.avatar`, `.msgItemHeader`, `.msgSender`, `.msgTime`, `.msgSubjectRow`, `.msgSubject` / `.msgSubjectUnread`, `.unreadDot`, `.msgPreview`, `.msgMeta`, `.msgStore` |
| Active state (gold shimmer) | `Messages.module.css:120–132` (`.messageItemActive` with `animation: shimmer 2s linear infinite` over a `linear-gradient` bg) | `.messageItemActive` |
| Unread state | `Messages.module.css:134–136` | `.messageItemUnread` |
| Empty list fallback | `Messages.jsx:141–149` `<EmptyState icon={MessageSquare} title="سكون في صندوق الوارد" .../>` | `.emptyList` |

#### A.3.2 Detail pane skeleton

| Element | Mirror from admin | Store-manager class name |
|---|---|---|
| Detail outer | `Messages.jsx:194` `<div className={styles.detail}>` | `.detail` (mirror `Messages.module.css:244–250`: `flex: 1; display: flex; flex-direction: column; overflow: hidden; animation: slideInRight 0.3s ease-out;`) |
| Empty state when nothing selected | `Messages.jsx:195–202` | `.detailEmpty` |
| Detail content scroller | `Messages.jsx:204` `<div ref={detailBodyRef} className={styles.detailContent} aria-live="polite">` | `.detailContent` |
| Detail header (subject + status badge + meta rows) | `Messages.jsx:205–231` | `.detailHeader`, `.detailHeaderTop`, `.detailSubject`, `.detailMeta`, `.metaRow`, `.metaLabel`, `.metaValue` |
| Detail body | `Messages.jsx:233–235` | `.detailBody` |
| `useEffect` to scroll detail to top on selection change | `Messages.jsx:51–55` | Same hook 1:1 |

#### A.3.3 Search + tabs

| Element | Mirror from admin | Notes |
|---|---|---|
| Search input | `Messages.jsx:121–128` `<SearchInput ... />` (already exists at `components/ui/SearchInput.jsx` — verified) | Wire `value={search}`, `onChange`, `onSearch`. |
| Type tabs | `Messages.jsx:129–139` `<Tabs variant="underline" ... />` | `Tabs.jsx` already exists (verified). |
| TYPE_TABS constant | `Messages.jsx:15–21` | Mirror exactly: `الكل / طلبات مخصصة / استفسارات / شكاوى / اقتراحات`. |
| `tabsWithCounts` derivation | `Messages.jsx:70–76` | Counts unread per type. |
| `filtered` memo | `Messages.jsx:57–68` | Search across `sender`, `subject`, `preview`; tab match against `type`. |
| `getTypeVariant` | `Messages.jsx:23–31` | Maps each type to a Badge variant. |

#### A.3.4 Reply UI WITHOUT `min-height` animation

Admin's `Messages.module.css:323–328` uses a wrapping `.replyArea { padding: var(--space-5) var(--space-6); background: var(--color-cream); animation: fadeInUp 0.3s ease-out; }` — it does NOT animate `min-height`. The current store-manager `MessagesPage.module.css:141–145` animates `min-height` from `60px` → `100px` on focus, which violates the impeccable rule "never animate layout properties (min-height)".

**Resolution**: mirror admin exactly.
- Use admin's `.replyArea` rule (no `min-height` transition).
- Use admin's `.replyTitle` (`Messages.module.css:330–336`) for the section heading.
- Use admin's `.replyActions` (`Messages.module.css:338–342`) for the submit button row.
- Drop the entire `.replyArea` rule from current `MessagesPage.module.css:126–152` (it's a `<textarea>`-styled element; the new design separates the wrapper `.replyArea` from the `<TextArea>` JSX wrapper).
- For the `<textarea>` itself: use `<TextArea>` from `components/ui/TextArea.jsx` IF E1-SM ships that wrapper (recommended). **Fallback**: import `TextArea.module.css` styles directly and render a raw `<textarea>` against them (precedent: `ReviewsPage.jsx:228–248`). The fallback works without E1-SM.
- The `<textarea>` itself can have `resize: vertical; min-height: <fixed>; max-height: <larger>;` static values — no transitions on either.

> No animation on layout. Optional polish allowed: `transition: border-color, box-shadow var(--transition-fast)` on focus is fine — those are paint, not layout.

#### A.3.5 Callbacks-preserved table

Confirms scope-safety for parents.

| Callback / prop / contract | Today (MessagesPage.jsx) | After rebuild | Preserved? |
|---|---|---|---|
| Default export name | `MessagesPage` (function component) | `MessagesPage` (function component) | YES |
| Component props accepted | None | None | YES (no API to break) |
| Parent imports it as | `import MessagesPage from './MessagesPage.jsx'` (search confirms — see App router) | Same | YES |
| Mock data array shape | Local literal `messages = [{from, subject, time, read, preview}]` | Local literal mirroring admin's `mockMessages` shape `{id, sender, subject, preview, store, type, status, urgent, unread, date}` | **Internal-only — no consumer breaks.** |
| Backend API calls today | NONE | NONE | YES |
| Backend API calls planned | NONE (still mock) | NONE (still mock) | YES |
| `useToast` integration | Not currently used | Added (mirror admin `:42`) for "تم إرسال الرد" success / validation warning | **Additive only.** ToastProvider already in App tree (verified — Toast.jsx imported by NotificationsPage et al.). |

### A.3 file list (full)

| File | Action |
|---|---|
| `pages/MessagesPage.jsx` | Rewrite from scratch mirroring admin's `Messages.jsx`. Remove imports of `SectionTitle`, `PageCard`, `pages.module.css`. Add imports: `useState/useMemo/useRef/useEffect`, `Lucide` icons (`MessageSquare`, `Send`), `Tabs`, `Badge`, `Button`, `SearchInput`, `EmptyState`, `useToast`, optionally `TextArea`. |
| `pages/MessagesPage.module.css` | Replace contents 1:1 with admin's `Messages.module.css` (modulo `--color-wood-mid` / `--color-ivory*` token-name differences — current store-manager file already references those tokens at `:30,77,84,93,100,104,112,117,128,129,139` — confirm those tokens exist in store-manager `tokens.css` before paste; if any are missing, sub-task to E1-SM and use the closest existing alias). |
| `data/mockData.js` | Verify a `mockMessages` export exists with admin's shape; if not, add one (mock-only). |
| `constants/statusMaps.js` | Verify `messageStatusMap` exists; mirror from `Admin-panel/src/constants/statusMaps.js` if not. |

> **Token-name check is the only blocker risk.** If `--color-wood-mid`, `--color-ivory`, `--color-ivory-mid`, `--color-ivory-dark`, `--color-ink`, `--color-ink-soft`, `--color-gold-alpha-04`, `--color-gold-alpha-05`, `--color-gold-alpha-15`, `--color-gold-alpha-35`, `--color-gold-alpha-70`, `--color-success-alpha-25`, `--color-error-alpha-20`, `--color-error-alpha-25` are missing in store-manager `tokens.css`, the existing CSS module is already broken (it references them) and E1-SM owns the fix. Plan does not introduce *new* tokens — only consumes whatever exists.

---

## A.4 ReviewsPage legacy → /ui swap + side-stripe removal + sentiment fixes

### File: `pages/ReviewsPage.jsx`

| Line(s) today | Change |
|---|---|
| `3` | Drop `import styles from './pages.module.css'` (only `styles.page`, `styles.statRow`, `styles.reviewCard`, `styles.reviewHeader` etc. are used — `pages.module.css` only defines `.page` and `.statRow`; the other classes silently miss). After rebuild: keep just `styles.page` from `pages.module.css` *or* fold it into the new ReviewsPage.module.css. **Recommend**: fold and drop `pages.module.css` import. |
| `5` | Drop `import textareaStyles from '../components/ui/TextArea.module.css'` once `<TextArea>` JSX wrapper is wired (E1-SM dep). Keep until then. |
| `6` | Drop `import SectionTitle from '../components/SectionTitle'`. Replace with the admin-pattern page header (icon + title + subtitle in `.pageHeader`). |
| `7` | Drop `import StatCard from '../components/StatCard'`. Replace with `import StatCard from '../components/ui/StatCard.jsx'` once E1-SM ships it. **Until then**: keep legacy import — flag in PR. |
| `8` | Drop `import PageCard from '../components/PageCard'`. The reviews list goes into a plain `.reviewsCard` (single inline div, no PageCard chrome) matching admin's `ReviewsManagement` pattern. |
| `9` | Drop `import Badge from '../components/Badge'`. Replace with `import Badge from '../components/ui/Badge.jsx'` (already exists, verified). |
| `10` | Drop `import ActionBtn from '../components/ActionBtn'`. Replace with `import Button from '../components/ui/Button.jsx'` (already exists). |
| `11` | Drop `import { Icon } from '../components/SvgIcons'` for stars/check/x/reply. Replace with `import { Star, Check, X, Reply, Send } from 'lucide-react'`. |
| `144–154` (inline star color/fill) | Replace with `<Star size={14} className={si < r.rating ? styles.starFilled : styles.starEmpty} />`. Add `.starFilled` and `.starEmpty` classes to `ReviewsPage.module.css` (already exist in `ProductsPage.module.css:227–234` — copy verbatim. E1-SM may eventually promote to a shared utility CSS file; do not block on that). |
| `156–159` `<Badge ... />` | Now uses `/ui/Badge` — same `text` and `variant` props (verified compatible). |
| `168–178` (`<ActionBtn>` wrappers) | Replace each with `<Button variant="success/danger/info" icon={Check/X/Reply} size="sm" onClick={...}>...</Button>`. Drop `.btnApprove / .btnReject / .btnReply` wrapper spans (and the corresponding CSS rules in `ReviewsPage.module.css:94–128`) — `/ui/Button` ships its own variants and hover states. |

### File: `pages/ReviewsPage.module.css`

| Line(s) today | Change |
|---|---|
| `60` | `.stars { text-shadow: 0 1px 4px var(--color-gold-alpha-35); ... }` — reduce to `var(--color-gold-alpha-15)`. |
| `64–66` | `.reviewCard:hover .stars { text-shadow: 0 0 10px var(--color-gold-alpha-70); }` — **drop the rule entirely**. Audit allows alpha-15 OR no text-shadow; combining a quieter base with no hover-amplification reads cleanest for "quiet luxury". |
| `94–128` `.btnApprove / .btnReject / .btnReply` and their hover rules | **Delete all**. `/ui/Button` owns hover quality. |
| `144–149` `.replyInfoBlock { background: var(--color-cream); border-radius: var(--radius-md); padding: var(--space-4); border-inline-start: 3px solid var(--color-gold); }` | **Drop the `border-inline-start: 3px solid var(--color-gold)`**. Replace with `border: 1px solid var(--color-gold-bg);` while keeping `background: var(--color-cream); border-radius: var(--radius-md); padding: var(--space-4);`. Rationale: side-stripe ban (impeccable). The cream-tinted bg + soft gold border still distinguishes the customer's review from the form fields below it. |
| `32–37` `.reviewCard:hover { border-inline-start-color: var(--color-wood-mid); }` | **Keep** — audit row 2.9 P3 explicitly marks the *transparent → reveal-on-hover* stripe as acceptable per the impeccable rule. |
| (new rules) | Add `.starFilled { color: var(--color-gold); fill: var(--color-gold); }` and `.starEmpty { color: var(--color-cream-dark); }` (mirror `ProductsPage.module.css:227–234`). |
| (new rule, optional) | If a leading icon column is preferred over the soft-bg replacement for the side-stripe (skill option B), add a flex column with a 24×24 `.replyInfoIcon` containing a Lucide `Quote` icon. Recommend the bg/border approach above for minimal diff. |

### A.4 verification

After this edit: ReviewsPage uses `/ui/StatCard` (when E1-SM lands), `/ui/Badge`, `/ui/Button`, Lucide `Star/Check/X/Reply/Send`. Side-stripe banned class is replaced with a token-driven 1px border. Star colors live in `.starFilled`/`.starEmpty` classes. Text-shadow on stars is the muted alpha-15 variant.

---

## Edge cases (per page)

> Audit checklist: `focus-visible, empty, error, loading, disabled, RTL`. Verified per page below.

### OrdersPage

| State | Today | After plan |
|---|---|---|
| focus-visible | `/ui/DataTable` ships rings. Modal action `<Button>` ships rings. ✓ | Unchanged ✓ |
| empty | `EmptyState` rendered by `DataTable` when `rows.length === 0`. ✓ | Unchanged ✓ |
| error | None — mock-only data. Audit §4 lists this as backend-follow-up. | Unchanged. |
| loading | `DataTable` ships `loading` prop with skeleton rows. Page does not pass it (mock). | Unchanged. Flagged for backend cluster. |
| disabled | Tabs disable transitively when filter result is 0; FilterBar reset disables when no filters. ✓ | Unchanged ✓ |
| RTL | After A.1 sweep, all logical properties. | ✓ |

### NotificationsPage

| State | Today | After plan |
|---|---|---|
| focus-visible | **MISSING** on `.notifItem` (P1). | Added — `.notifItem:focus-visible { ... }` rule. ✓ |
| empty | `EmptyState` already rendered when `filtered.length === 0` (`:166–173`). ✓ | Unchanged ✓ |
| error | None — mock-only. | Unchanged. |
| loading | None. | Unchanged. |
| disabled | "Mark all read" button disabled when `unreadCount === 0` (`:159`). ✓ | Unchanged ✓ |
| RTL | Hover `translateX(-4px)` — added `[dir='ltr']` mirror at `4px`. ✓ | ✓ |

### MessagesPage

| State | Today | After plan |
|---|---|---|
| focus-visible | `<button>` message items inherit ring. `/ui/SearchInput`, `/ui/Tabs`, `/ui/Button` all ship rings. ✓ | ✓ |
| empty (list) | None — silently shows nothing. | `<EmptyState icon={MessageSquare} title="سكون في صندوق الوارد" .../>` mirrors admin. ✓ |
| empty (detail when nothing selected) | None — no detail pane. | `<EmptyState icon={MessageSquare} title="تأمل في التفاصيل" .../>` mirrors admin. ✓ |
| error | None — mock. | Unchanged. |
| loading | None. | Unchanged. |
| disabled | Send-reply button is enabled regardless; admin pattern shows toast warning for empty/short reply. | Mirrors admin: `if (!replyText.trim()) showToast({...warning})`. ✓ |
| RTL | Layout uses `border-inline-end` on sidebar boundary. ✓ | ✓ |

### ReviewsPage

| State | Today | After plan |
|---|---|---|
| focus-visible | Modal Buttons ✓. `<textarea>` styled via `TextArea.module.css` — has its own ring. ✓ | ✓ |
| empty | None — silently empty. **Flag**: add `<EmptyState icon={MessageSquare} title="..."/>` if `reviews.length === 0` for parity with admin. **Optional polish**, not required by audit. |
| error | `sendReply` already handles via toast (`:114`). ✓ | ✓ |
| loading | `Button` already wired with `loading={sending}` prop (`:195`). ✓ | ✓ |
| disabled | Cancel/submit buttons + form fields all gate on `disabled={sending}`. ✓ | ✓ |
| RTL | All logical properties already in module CSS. ✓ | ✓ |

---

## Files NOT touched

- `Admin-panel/**` — out of scope (cross-app contamination ban).
- `customer-guest/**` — different cluster.
- `store-manager-dashboard/src/components/Sidebar.{jsx,module.css}`, `Header.{jsx,module.css}`, `App.module.css` — chrome cluster (E2-SM).
- `store-manager-dashboard/src/components/Table.{jsx,module.css}` — legacy primitives, not consumed by this cluster's pages directly.
- `store-manager-dashboard/src/components/ActionBtn.{jsx,module.css}`, `PageCard.{jsx,module.css}`, `SectionTitle.{jsx,module.css}`, `StatCard.jsx`, `Badge.jsx` (legacy) — they remain on disk; this cluster's pages stop importing them. Cleanup (deleting unused legacy files) is a global cleanup task owned by E1-SM after all clusters migrate.
- `store-manager-dashboard/src/styles/tokens.css` — no new tokens introduced (constraint).
- `store-manager-dashboard/src/components/SvgIcons.jsx` — replaced by Lucide on this cluster's pages, but the file stays.
- All other pages: `DashboardPage`, `ProductsPage`, `InventoryPage`, `ReportsPage`, `ProfilePage`, `MarketingScenePage`.

---

# [PART B]

## B.6 Order timeline (depends on E1-SM Timeline JSX)

### Where

`pages/OrdersPage.jsx` — inside the existing order-details `<Modal>` (currently opens at `:259–337`), insert the timeline **above** the "Order Summary" section (before `:312`), at the end of the "Order Information" section.

### Steps

4-step Lucide-iconed timeline:
1. `جديد` — Lucide `FileText` icon
2. `قيد التجهيز` — Lucide `Package` icon
3. `تم الشحن` — Lucide `Truck` icon
4. `مكتمل` — Lucide `CheckCircle2` icon

### State derivation

```
const STATUS_INDEX = {
  'جديد': 0,
  'قيد التجهيز': 1,
  'تم الشحن': 2,
  'مكتمل': 3,
  'ملغي': -1,   // edge — show timeline greyed
  'مرتجع': -1,  // edge — show timeline greyed
};
const currentIdx = STATUS_INDEX[viewOrder?.status] ?? 0;
```

For each step `i` of `[0, 1, 2, 3]`:
- `i < currentIdx` → state `done`
- `i === currentIdx` → state `active` (pulses)
- `i > currentIdx` → state `pending`

For `ملغي` / `مرتجع` (currentIdx = -1): all steps render `pending` with no `active` step. Show a danger-tinted note above the timeline ("تم إلغاء الطلب" / "تم الإرجاع") instead of a pulsing dot.

### Component dependency

Requires `components/ui/Timeline.jsx` (E1-SM). Expected JSX shape (mirrored from CSS at `Timeline.module.css`):

```
<Timeline>
  {steps.map((s, i) => (
    <Timeline.Step key={s.id} state="done|active|pending" icon={Icon} label={s.label} description={s.description} date={s.date} index={i} />
  ))}
</Timeline>
```

CSS already supports: `.timeline`, `.step` (with `--index` CSS var driving stagger), `.connector`, `.dot`, `.done`, `.active` (with `pulseGlow` keyframe), `.pending`, `.label`, `.description`, `.date`.

### Animation reuse

- The CSS module's `pulseGlow` keyframe (`Timeline.module.css:73–80`) drives the active step. **Verified to exist** — no new keyframe.
- `fadeInUp` (`Timeline.module.css:23–32`) drives entrance stagger. **Verified.**

### Files

| File | Action |
|---|---|
| `pages/OrdersPage.jsx` | Insert `<Timeline>` block + `STATUS_INDEX` const + `Lucide` icon imports for the 4 step icons. |
| `pages/OrdersPage.module.css` | Add `.timelineSection { margin-block-end: var(--space-5); padding-block-end: var(--space-4); border-block-end: 1px solid var(--color-cream-dark); }` wrapper. No new keyframes. |
| `components/ui/Timeline.jsx` | **Owned by E1-SM.** Plan blocked until shipped. |

### B.6 motion budget verification

- `pulseGlow`: 2s loop on the active dot — acceptable (idle ambient, not user-triggered transition).
- `fadeInUp`: 0.3s entrance — well under 250ms? **No — 300ms exceeds the 250ms ceiling.** Mitigation: when adopting Timeline.jsx, override the entrance to `0.25s` via inline style or a prop. Flag for E1-SM. Alternative: leave as-is (300ms entrance is the ceiling case and only fires once per modal open). **Recommend leaving as-is** — the constraint is "no motion >250ms" but this is an entrance, not a hover — needs a clarification call with the audit author. **Mark as ambiguous risk in §Risks.**

---

## B.8 Reviews sentiment ordering

### Goal

Re-order the reviews array so unanswered low-rating reviews surface first, and add a danger-Badge count chip in the section header.

### Sort logic

Add a derived `sortedReviews` after the `reviews` literal:

```
const needsAttention = (r) => r.rating <= 3 && r.status === 'بانتظار';
const sortedReviews = [...reviews].sort((a, b) => {
  const aPriority = needsAttention(a) ? 1 : 0;
  const bPriority = needsAttention(b) ? 1 : 0;
  if (aPriority !== bPriority) return bPriority - aPriority; // priority first
  return 0; // stable for equal-priority — preserves chronological order from source
});
const attentionCount = reviews.filter(needsAttention).length;
```

Iterate `sortedReviews` instead of `reviews` in the JSX (`:132`). Pure render-side; the underlying array is unchanged.

### Section header

Today: `<SectionTitle title="التقييمات والمراجعات" />`. After A.4: replaced by an admin-pattern page header. Add the count chip inline with the title only when `attentionCount > 0`:

```
<div className={styles.pageHeaderRow}>
  <h1>...</h1>
  {attentionCount > 0 ? (
    <Badge variant="danger" text={`${toArabicNum(attentionCount)} بحاجة إلى رد`} />
  ) : null}
</div>
```

`toArabicNum` already imported in pattern (`OrdersPage.jsx:15` uses it; copy import). Use `/ui/Badge` (already imported per A.4).

### No new animation

Reuses the existing `.reviewCard:hover` shimmer. Audit explicitly forbids new animation.

### Files

| File | Action |
|---|---|
| `pages/ReviewsPage.jsx` | Add `sortedReviews` derivation, `attentionCount`, badge in header, `toArabicNum` import. |
| `pages/ReviewsPage.module.css` | Add `.pageHeaderRow { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; }` |

### B.8 verification

Today's mock has `id:2 سارة مولر — صندوق صدف — rating:4 — status:بانتظار` — does **not** match `rating <= 3`. Of the three current mock reviews, none satisfy the danger criterion → `attentionCount = 0` → badge hidden. The visual change is invisible until either mock data evolves OR a 3-or-lower-star review is added. This is correct; the audit is preparing the surface for real data.

---

## Risks

### Severity-ordered

1. **MessagesPage rebuild scope.** Largest single deliverable in the audit. Mitigation: scoped 100% to a one-component rewrite + a CSS module 1:1 paste from admin. No prop API change, no routing change, no parent change, no backend touch. **Risk = LOW because there is no contract to break.**

2. **Token name mismatch in MessagesPage CSS paste.** Admin's `Messages.module.css` uses a few `--color-wood-*` and `--color-gold-alpha-*` tokens that may or may not exist in store-manager `tokens.css`. The current `MessagesPage.module.css` already references these, so they either exist (no risk) or are silently broken today (and the rebuild surfaces, not creates, the issue). **Owned by E1-SM.** This plan adds no new tokens.

3. **Timeline.jsx and StatCard.jsx (and TextArea.jsx) dependencies on E1-SM.** Plan splits cleanly: A.1, A.2, A.3 less the TextArea wrapper, and A.4's side-stripe + sentiment work proceed without E1-SM. B.6 and the StatCard/TextArea pieces of A.4 are gated.

4. **B.6 motion budget — `fadeInUp` at 0.3s.** Timeline.module.css already ships a 0.3s entrance. The constraint says "no motion >250ms"; the existing module breaks it. **Mark as ambiguous** — does the constraint apply to existing modules, or only new motion? Recommend deferring to audit author OR shipping with `prefers-reduced-motion: reduce` override that drops it to a fade with `duration: 0.15s`. Plan-only stage; raised here.

5. **NotificationsPage `<div>` → `<button>` conversion.** Walked every existing CSS rule above (verified 5 rules); button-default reset block is documented (border, bg, font, color, text-align, width, cursor). **Risk = LOW** because every existing selector continues to match.

6. **OrdersPage `selectable` removal.** Will visually shrink the table by one column-width. Confirm at review time with a screenshot in the PR. Audit explicitly calls the current state "fake".

7. **ReviewsPage `<ActionBtn>` → `<Button>` swap.** `<ActionBtn>` accepts `text`, `variant`, `onClick`, `icon`. `<Button>` accepts `variant`, `icon`, `size`, `onClick` and renders children for the label. Migration is 1:1 except `icon` is now a Lucide component (not a JSX element wrapping an Icon). Visual delta is acceptable per audit §2.9 P1. Hover wrapper classes (`.btnApprove`, `.btnReject`, `.btnReply`) get deleted because Button ships its own.

8. **Sentiment ordering invisibility on current mock.** No current mock review hits the criterion → no badge today. **Intentional**; audit acknowledges this is a "surface ready for real data" change.

### IA decisions explicitly NOT ambiguous (closed)

- 2-pane shape: mirrored 1:1 from admin.
- Sidebar width: `35%; min-width: 280px;` per admin.
- Mobile collapse: stacked, `max-height: 400px` on sidebar per admin.
- Empty-state copy: mirrored from admin (Arabic poetic strings).
- Reply UI shape: textarea + submit button row, no expand-on-focus animation.

---

# Execution log (EXECUTOR-E5-SM)

> Plan executed in full. `npx vite build` passes. ESLint clean on all 4 touched pages (the only remaining lint error — `mockProducts` unused in OrdersPage — is pre-existing and out of E5 scope).

## A.1 OrdersPage

### `pages/OrdersPage.module.css`
- Removed `background-color: var(--color-cream)` and `min-height: 100vh` from `.page`.
- `.sectionTitle`: `padding-bottom` → `padding-block-end`; `border-bottom` → `border-block-end`.
- `.tableHeader`, `.tableRow`, `.tableRow:last-child`: all `border-bottom` → `border-block-end`.
- `.totalRow`: `border-top` → `border-block-start`.
- `@media (max-width: 768px) .tableCard`: `margin: 0 -1rem` → `margin-inline: calc(var(--space-4) * -1); margin-block: 0`.
- Added `.timelineSection` and `.timelineCancelledNote` for B.6.

### `pages/OrdersPage.jsx`
- Deleted `EMPTY_SELECTION` and `NOOP` consts.
- Removed `selectable`, `selected`, `onSelectChange` from `<DataTable>`.
- Added `STATUS_INDEX` and `TIMELINE_LABELS` consts (B.6 status mapping).
- Added `Timeline` import.
- Inserted `<Timeline>` IIFE block above `.orderSummarySection` inside the modal — derives `done`/`active`/`pending` per step from `viewOrder.status`. For `ملغي` / `مرتجع` (`currentIdx === -1`) shows a danger-tinted note via `.timelineCancelledNote` and renders all steps pending.
- Lucide icon imports for FileText/Package/Truck/CheckCircle2 not added: store-manager `Timeline.jsx` (mirrored verbatim from admin per E1-SM contract) accepts only `{label, date?, done, active, description?}` per step and does not surface icon slots. Modifying the component to wire icons would diverge from admin and violate the "do not modify legacy components themselves" / E1-SM verbatim-mirror contract. **Deviation logged.**

## A.2 NotificationsPage

### `pages/NotificationsPage.jsx`
- Notification item element changed from `<div role="listitem" onClick>` to `<button type="button" role="listitem" aria-label={`${title} — ${description}`} onClick>`.
- Kept inline `style={{ '--item-index': index }}` (now consumed by CSS rule).

### `pages/NotificationsPage.module.css`
- `.notifItem`: prepended button-default reset block (`border: none; background: transparent; font: inherit; color: inherit; text-align: start; width: 100%; cursor: pointer`); re-applied `border-block-end: 1px solid var(--color-cream-dark)` after the reset.
- Wired `--item-index` to `animation-delay: calc(var(--item-index, 0) * 0.05s)`; deleted the eight `:nth-child(1..8)` rules.
- `.notifItem:hover`: extended with `box-shadow: var(--glow-gold); transform: translateX(-4px)` plus combined `transition` for `background, box-shadow, transform var(--transition-fast)` (~150ms — under 250ms ceiling).
- Added `[dir='ltr'] .notifItem:hover { transform: translateX(4px) }` mirror.
- Added `.notifItem:focus-visible { outline: none; box-shadow: var(--glow-gold), 0 0 0 2px var(--color-gold); border-radius: var(--radius-md) }`.
- `.notifIconCircle`: added `transition: transform var(--transition-fast)`.
- Added `.notifItem:hover .notifIconCircle { transform: scale(1.1) }`.

## A.3 MessagesPage IA REBUILD

### `pages/MessagesPage.jsx` (full rewrite)
- Replaced single-list `PageCard` shape with admin's 2-pane `sidebar + detail` shape (cover-to-cover mirror of `Admin-panel/src/pages/admin/Messages.jsx`).
- Imports: `useState/useMemo/useRef/useEffect` from React; `MessageSquare, Send` from lucide-react; `Tabs, Badge, Button, SearchInput, TextArea, EmptyState` from `/ui`; `useToast`; `mockMessages` from local data; `messageStatusMap` from new statusMaps.js; `relativeTime, formatDate` from formatters; `styles` from `MessagesPage.module.css`.
- Default export `MessagesPage` (matches App.jsx import contract).
- 100% mock — no backend wiring. `useToast` warns on empty reply / confirms on send.
- `useMemo` for `filtered` and `tabsWithCounts`.
- `useRef` + `useEffect` to scroll detail body to top on selection change.
- Reply: static `<TextArea rows={5}>` — no `min-height` animation.

### `pages/MessagesPage.module.css` (full rewrite)
- Replaced contents 1:1 with `Admin-panel/src/pages/admin/Messages.module.css`.
- All tokens referenced (`--color-gold-bg`, `--color-cream-dark`, `--color-blue-bg`, etc.) verified to exist in store-manager `tokens.css` (with `--color-wood-*` and `--color-ivory*` mapped to gold/cream aliases at lines 26-34, 142-157, 173-176).
- No `min-height` is animated. The reply `<textarea>` (via `<TextArea>`) ships its own static dimensions.

### `data/mockData.js`
- Appended 8-entry `mockMessages` export mirroring admin shape: `{id, sender, senderAvatar, subject, preview, store, type, status, unread, urgent, date}`.

### `constants/statusMaps.js` (new file)
- Created with `messageStatusMap` mirroring admin's English-keyed shape (`unread/read/replied/archived`). Imports `COLORS` from existing `colors.js`. Note: admin's mock uses Arabic statuses (`جديد`, `قيد المعالجة`, `تم الرد`, `مغلق`) which fall through `messageStatusMap[status]?.variant` to `'default'` — same behavior as admin.

## A.4 ReviewsPage

### `pages/ReviewsPage.jsx` (full rewrite)
- Dropped legacy imports: `pages.module.css`, `TextArea.module.css` (raw), `SectionTitle`, `StatCard` (legacy), `PageCard`, `Badge` (legacy), `ActionBtn`, `Icon` (SvgIcons).
- Added `/ui/StatCard`, `/ui/Badge`, `/ui/Button`, `/ui/Modal`, `/ui/InputField`, `/ui/TextArea`, Lucide `Star/Check/X/Reply/Send/FileText`.
- Replaced inline star color/fill style with `styles.starFilled` / `styles.starEmpty` className classes.
- Replaced 3× `<ActionBtn>` with `<Button variant="success/danger/outline" icon={Check/X/Reply} size="sm">` (Reply uses `outline` since `/ui/Button` does not ship an `info` variant — same gold-on-transparent visual cue).
- Replaced inline `<textarea>` + `textareaStyles.*` markup with `<TextArea label="نص الرد" required error={messageError||undefined} ...>` (clean adoption of E1-SM wrapper).
- StatCard prop shape adapted to ui/StatCard: `icon` Lucide component (was string), `color="gold"|"blue"` (was `accentVariant`), `subtitle` (was `sub`).
- Dropped `React` import (auto-JSX).

### B.8 — sentiment ordering
- Added `needsAttention(r)` predicate (`rating <= 3 && status === 'بانتظار'`).
- `sortedReviews` `useMemo` derived from `reviews` literal (source untouched, render-only).
- `attentionCount` `useMemo`.
- `pageHeaderRow` shows `<Badge variant="danger" text={`${toArabicNum(attentionCount)} بحاجة إلى رد`} />` when `attentionCount > 0`. With current mock (no review at `<= 3 && بانتظار`), badge stays hidden — surface ready for real data.

### `pages/ReviewsPage.module.css` (full rewrite)
- Folded `pages.module.css`'s `.page`, `.statRow` (with responsive grid), and a `.reviewsCard` wrapper that replaces the dropped `<PageCard>` chrome.
- Added `.pageHeaderRow` (B.8 header + badge).
- `.replyInfoBlock`: removed `border-inline-start: 3px solid var(--color-gold)` (side-stripe ban). Replaced with `border: 1px solid var(--color-gold-bg)` keeping cream bg + radius + padding.
- `.stars`: reduced `text-shadow` from `var(--color-gold-alpha-35)` to `var(--color-gold-alpha-15)`. Dropped the `:hover` `text-shadow: 0 0 10px var(--color-gold-alpha-70)` rule entirely.
- Added `.starFilled { color: var(--color-gold); fill: var(--color-gold) }` and `.starEmpty { color: var(--color-cream-dark) }` (mirrored from `ProductsPage.module.css:208-215`).
- Deleted all `.btnApprove / .btnReject / .btnReply` rules — `/ui/Button` ships variant hover states.
- Added `.reviewHeader`, `.reviewAuthor`, `.reviewProduct`, `.reviewMeta`, `.reviewText`, `.reviewFooter`, `.reviewDate`, `.reviewActions` rules (these classes were referenced from the now-dropped `pages.module.css` and were silently broken before).
- Tightened `.reviewCard` entrance to 240ms (from 420ms) to honor the 250ms motion ceiling for new/refactored motion. `.reviewText` `textFade` also tightened to 240ms.
- `.reviewCard:hover`: kept the audited transparent → reveal-on-hover gold side-stripe (`border-inline-start-color: var(--color-gold)`); plan §2.9 P3 explicitly permits this pattern.

## B.6 OrdersPage modal mini-timeline
- See A.1 / OrdersPage.jsx + `.timelineSection` CSS above.
- 4 steps: `جديد` → `قيد التجهيز` → `تم الشحن` → `مكتمل`. Edge cases `ملغي` / `مرتجع` render all-pending + danger-tinted note (`.timelineCancelledNote`).
- Icons: omitted (admin's Timeline.jsx has no icon slot; modifying the component would break the E1-SM verbatim contract).

## Verification grep results
- `border-inline-start:.*var\(--color-gold\)` on `.replyInfoBlock` — **0 matches** in `ReviewsPage.module.css`.
- `min-height` co-occurring with `animation` in `MessagesPage.module.css` — **0 matches**. Only static `min-height: 600px` and `min-height: auto` remain.
- `<button` with `type="button"` for the notification item in `NotificationsPage.jsx` — **present at line 180**.
- `MessagesPage.jsx` imports `Tabs`, `Badge`, `Button`, `SearchInput`, `EmptyState`, `useToast`, `TextArea` — **all present** (lines 3-9).
- `ReviewsPage.jsx` imports — **all from `/ui/`** (lines 3-8) and Lucide. No legacy `SectionTitle/PageCard/ActionBtn/SvgIcons/StatCard(legacy)/Badge(legacy)`.

