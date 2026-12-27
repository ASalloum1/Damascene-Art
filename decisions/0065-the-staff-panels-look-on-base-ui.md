# 0065. Give the staff panels the new site's look, on Base UI and our own CSS

- **Status:** Accepted
- **Date:** 2026-12-27
- **Decided by:** the owner, in [#404](https://github.com/ASalloum1/Damascene-Art/issues/404). He approved the whole design on 2026-12-27 («اعتمد»), at commit `e016e356b9444eac9eb53334bd701c4fc210929c` of `prototype/404-staff-look`. The library, the font and the frame are his choices of 2026-12-26.
- **Replaces:** the colour values of [ADR 0053](0053-one-palette-light-and-dark.md) and the navy title bar of [ADR 0049](0049-staff-popup-look.md). Their other rules stay.

## Context

The customer site got a new look (walnut, wine ink and pearl), and the three staff panels kept the navy one. Their dialogs, menus, tabs and tables were written several times, so the same thing looked and answered the keyboard differently from page to page. An employee works in these panels all day, for years: they had to become clearer and faster, not more decorated.

## Decision

- **Parts:** dialogs, side panels, menus, tabs, tooltips, popovers and long choices stand on [Base UI](https://base-ui.com/react/overview/about) (`@base-ui/react`), which brings the behaviour, the keyboard and Arabic direction, and no look. The look is our CSS Modules. Each part exists once, in `frontend/shared/ui/`, and pages use it from there. Two more libraries, each for one thing: `react-day-picker` for dates, and `recharts` for the charts of the reports page, loaded with that page.
- **Colours:** still only in `frontend/shared/palette.css`, with the contrast rules of ADR 0053. The names kept their old words: "navy" is the walnut, "gold" a quiet copper.
- **Frame:** the side menu, the top bar and the logo's side of the sign-in are walnut round the light pages, and pearl with wine ink round the dark ones. What stands on the frame reads the `--color-frame-*` names only. The menu opens over the page. The top bar holds the page's name, the search, the bell and the account; a page's own buttons stand in its first row.
- **Letters:** IBM Plex Sans Arabic in 400, 500 and 600. Body 14 px, reading 16, second line 13, smallest 12. Printed receipts, reports and PDF labels use it too; the labels load TTF copies from the `public/fonts/` of their app.
- **One way for each thing:** a record opens in a side panel beside its list, with its number in the address. Two do not have it there yet: an opened vendor invoice and an opened till. What is done to a row now and then (edit, stop, delete) stands behind its ⋮; what is turned on and off all day is a switch; the next step of a piece of work is a button with words. What reaches customers and cannot simply be taken back asks first.

## Alternatives rejected

- **shadcn/ui, or another library with Tailwind:** a second styling system beside CSS Modules and the palette, for parts that stand on such a base layer anyway. Its blocks served as a reference for structure and states.
- **HeroUI and Tamagui:** their own styling systems; Tamagui is also made for phone apps first.
- **TanStack Table:** our tables sort and page on the server or show one short list.
- **Only new colours on the old pages:** tried first. The owner found it too little: the pages kept their order, their repeated sentences and their few rows on a screen.
- **An opened order in a window in the middle:** it covers the list. He compared both on a full year of orders and chose the panel on 2026-12-27. The approved commit named above still has the window (`&variant=window` in the address of an order).
- **Dark pages inside a dark frame:** the frame and the page ran into each other. He chose the pearl frame on a live preview.

## Consequences

- A new page takes its parts from `frontend/shared/ui/`. A part that is missing is added there, not in the page.
- A Base UI part first imported in a lazy piece also goes into `optimizeDeps.include` of both apps ([AGENTS.md](../AGENTS.md)).
- The customer storefront keeps its old look, its own parts and a copy of the old colours (`frontend/customer-guest/src/styles/palette.css`) until it changes over ([#402](https://github.com/ASalloum1/Damascene-Art/issues/402)). Then the copy goes, and one palette serves the three apps again, as ADR 0053 wants.
