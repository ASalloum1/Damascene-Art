# Issue 231: «توليداتي السابقة» strip comparison

The issue keeps the strip's existing design and changes only where its items come from (the server, last 3) and its two labels. These pairs compare the strip before and after that change.

## Reference and scenario

- **Reference:** the existing session-only strip, `HistoryStrip.jsx` and its page at [`b6c3840d`](https://github.com/ASalloum1/Damascene-Art/commit/b6c3840d3984725f177f89abda5d27ad3882bcea). There is no separate prototype; the issue asks for "the same design as the current strip".
- **Application:** [`860cc925`](https://github.com/ASalloum1/Damascene-Art/commit/860cc9259f4f786dce1ff4f1dbca756d957579ef). After it, the page dropped only a client-side cap of 3 that the server already applies, and the rest is server-side, so the rendered strip is unchanged.
- **Scenario:** a signed-in customer, light theme, after four generations. The generation and list routes were stubbed with four committed test fixtures (`frontend/customer-guest/tests/fixtures/`), so each thumbnail is distinct. The capture scrolled the strip into view without smooth scrolling and waited for three loaded thumbnails.

| Language | Viewport | Before | After |
| --- | --- | --- | --- |
| Arabic | 1280×900 | [before](001-before-strip-ar-1280.png) | [after](001-after-strip-ar-1280.png) |
| Arabic | 390×844 | [before](002-before-strip-ar-390.png) | [after](002-after-strip-ar-390.png) |
| English | 1280×900 | [before](003-before-strip-en-1280.png) | [after](003-after-strip-en-1280.png) |
| English | 390×844 | [before](004-before-strip-en-390.png) | [after](004-after-strip-en-390.png) |

## Result

An independent visual reviewer compared the four pairs and judged that the after state keeps the strip's design concept in all four, with no concept-level deviation. The differences are the intended ones:

- The heading reads «توليداتي السابقة» / "My previous generations" instead of «المحاولات السابقة».
- The region is named «سجل التوليدات» / "Generation history" instead of «السجل المؤقت».
- The strip now lists the last 3 saved generations, so its first thumbnail is the result on show. The owner deferred a «الحالية» marker for it to the app-wide polish pass (decision recorded on issue 231).

## Not captured

- A strip with one or two thumbnails. The component and its layout are the ones the old strip used for a single item.
- The loading, empty, and failed-read states. In each the strip is not rendered, as the old strip was when empty.
- The dark theme.
