# POLISH — Timeline Icon Slot + Order Timeline Lucide Wiring

**Date:** 2026-05-09
**Operator:** TIMELINE-ENHANCER
**Scope:** Add optional `icon` slot to admin's Timeline component, mirror byte-for-byte to SM, wire Lucide icons into both apps' Order timelines.

---

## 1. API Addition (purely additive)

### `Timeline.jsx` — new `icon` slot on each step

```diff
 /**
- * @param {Array<{label, date?, done, active, description?}>} steps
+ * @param {Array<{label, date?, done, active, description?, icon?}>} steps
+ *   `icon` is an optional Lucide icon component (or any component accepting `size`).
+ *   When provided, it renders inside the dot at 16px and inherits color via currentColor.
+ *   When absent, the dot renders exactly as before (pixel-identical fallback).
  */
 export default function Timeline({ steps = [] }) {
   return (
     <ol className={styles.timeline} aria-label="المراحل الزمنية">
       {steps.map((step, index) => {
         const isLast = index === steps.length - 1;
         const statusClass = step.done ? styles.done : step.active ? styles.active : styles.pending;
+        const Icon = step.icon;

         return (
           <li key={index} className={[styles.step, statusClass].join(' ')} style={{ '--index': index }}>
             {!isLast ? <div className={styles.connector} /> : null}

-            <div className={styles.dot} aria-hidden="true">
+            <div
+              className={[styles.dot, Icon ? styles.dotWithIcon : ''].join(' ').trim()}
+              aria-hidden="true"
+            >
               {step.active ? <div className={styles.pulse} /> : null}
+              {Icon ? <Icon size={16} strokeWidth={2} aria-hidden="true" /> : null}
             </div>
             …
```

### `Timeline.module.css` — new minimal rules

```css
/* Optional icon inside dot — additive, only applies when icon is provided */
.dotWithIcon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.dotWithIcon > svg {
  color: currentColor;
  position: relative;
  z-index: 1;
}

.done .dotWithIcon,
.active .dotWithIcon {
  color: var(--color-white);
}

.pending .dotWithIcon {
  color: var(--color-cream-dark);
}
```

**Constraints honored:**
- API change is purely additive — no consumer without `icon` is affected.
- No new design tokens introduced. Icon color uses `currentColor`, cascading from `.dotWithIcon`'s state-driven color rule (white on done/active gold dot, cream-dark on pending).
- Icon size capped at 16px to fit inside the existing 24px dot circle.
- No motion changes — `pulseGlow` and `pulse` keyframes untouched.
- Fallback path (no `icon` prop) remains pixel-identical to today's behavior.

---

## 2. Files Modified

| Path | Change |
|---|---|
| `Admin-panel/src/components/ui/Timeline.jsx` | Add optional `icon` slot rendering |
| `Admin-panel/src/components/ui/Timeline.module.css` | Add `.dotWithIcon` + state colors |
| `store-manager-dashboard/src/components/ui/Timeline.jsx` | Mirrored from admin |
| `store-manager-dashboard/src/components/ui/Timeline.module.css` | Mirrored from admin |
| `Admin-panel/src/pages/admin/OrdersManagement.jsx` | Import 4 Lucide icons + pass via `TIMELINE_ICONS` array on each step |
| `store-manager-dashboard/src/pages/OrdersPage.jsx` | Same wiring as admin |

---

## 3. Byte-Parity Confirmation (admin ↔ SM)

```
$ sha256sum Timeline.jsx Timeline.module.css (both apps)
0b4f6229b871695584a10cdeb994280dc9d1d56916ef90d84888ad72125f26a1  Admin-panel/.../Timeline.jsx
0b4f6229b871695584a10cdeb994280dc9d1d56916ef90d84888ad72125f26a1  store-manager-dashboard/.../Timeline.jsx
2f5ac01ed769f2cf7e1137eefd6dafa40617aa1b470d2d07ffbfd5a61d0bacfa  Admin-panel/.../Timeline.module.css
2f5ac01ed769f2cf7e1137eefd6dafa40617aa1b470d2d07ffbfd5a61d0bacfa  store-manager-dashboard/.../Timeline.module.css

$ wc -c
1928  Admin-panel/.../Timeline.jsx
1928  store-manager-dashboard/.../Timeline.jsx
3294  Admin-panel/.../Timeline.module.css
3294  store-manager-dashboard/.../Timeline.module.css
```

Identical SHA256 hashes and byte counts → byte-for-byte parity verified.

---

## 4. Order Timeline Visual — Icon Assignments

The same 4-step order status timeline now has Lucide icons in both apps:

| # | Status (AR) | Lucide icon |
|---|---|---|
| 0 | جديد (New) | `FileText` |
| 1 | قيد التجهيز (Preparing) | `Package` |
| 2 | تم الشحن (Shipped) | `Truck` |
| 3 | مكتمل (Completed) | `CheckCircle2` |

Wiring in both consumers:
```js
const TIMELINE_ICONS = [FileText, Package, Truck, CheckCircle2];
…
const steps = TIMELINE_LABELS.map((label, i) => ({
  label,
  icon: TIMELINE_ICONS[i],
  done: !isCancelled && i < currentIdx,
  active: !isCancelled && i === currentIdx,
}));
```

This closes the E5-SM deviation noted on B.6 (timeline shipped without per-step icons), and the matching admin-backport gap.

---

## 5. Build Result

| App | Result |
|---|---|
| `Admin-panel` | `vite build` → built in 884ms, 2525 modules transformed, no errors |
| `store-manager-dashboard` | `vite build` → built in 1.04s, 2517 modules transformed, no errors |

Only pre-existing warnings about chunk sizes (`react-pdf.browser`, `index`) remained — unrelated to this change. Customer-guest is untouched (no Timeline consumer).

---

## 6. Verification Greps

- `<Timeline\b|steps:\s*\[` in both consumer pages → `<Timeline steps={steps} />` still in both files (admin line 353, SM line 342).
- `FileText|Package|Truck|CheckCircle2` Lucide imports → present in both `OrdersManagement.jsx` (lines 6–9) and `OrdersPage.jsx` (lines 5–8) plus the `TIMELINE_ICONS` array declaration.
