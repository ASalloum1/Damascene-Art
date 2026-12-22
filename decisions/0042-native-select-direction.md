# 0042. Native select lists open below the field when space permits

The owner approved this rule for all three apps on 2026-12-16. [Chromium’s default](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/core/html/resources/html.css#L2237-L2260) can put a list above its field even when it fits below. The [shared picker style](../frontend/shared/styles/selectLists.css) uses `position-try-order: normal` to try below first and retain the browser’s fallback positions when space runs out.

The two local overrides for refund reasons and settlement branches would have left other lists inconsistent. The shared rule applies only to native `select::picker(select)` lists. Header menus, sideways submenus, custom popovers and flyouts keep their existing placement.
