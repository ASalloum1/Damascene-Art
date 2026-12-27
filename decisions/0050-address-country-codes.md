# 0050. Save customer countries as ISO 3166-1 alpha-2 codes

Accepted 2026-12-21 for [country selection](https://github.com/ASalloum1/Damascene-Art/issues/374).

A misspelling can hide the refused delivery action. New and edited customer addresses and inline checkout therefore require an uppercase code from [the shared list](../backend/resources/countries.json). Checkout with a saved address copies its country unchanged. Do not migrate old free text or guess corrections. Display that text verbatim. On edit, match a known Arabic or English name or leave the selection empty. Existing domestic spellings and the blank legacy default remain valid for [refused delivery](0044-refused-delivery.md).

Use the device time zone only to suggest a new address, with Syria as the fallback. An incorrectly configured device can suggest the wrong country. The customer's choice wins. IP lookup can follow a VPN and geolocation would need permission.

[The generator](../tools/generate-countries.mjs) reads IANA [iso3166.tab](https://data.iana.org/time-zones/tzdb/iso3166.tab), [zone.tab](https://data.iana.org/time-zones/tzdb/zone.tab) and installed tzdata.zi links, including [legacy names](https://data.iana.org/time-zones/tzdb/backward). Each zone.tab row identifies one country. zone1970.tab can group several. Names come from Node Intl.DisplayNames. The first snapshot uses tzdb 2026f and CLDR 48. Review changes to names against preview shipping rate keys before refreshing. Bundling one snapshot keeps server validation and both languages in sync without runtime requests.

**Owner decision (2026-12-21):** the generator leaves out IL and names PS «فلسطين» / "Palestine" instead of CLDR's «الأراضي الفلسطينية» / "Palestinian Territories". Device zones that tzdb maps to IL (`Asia/Jerusalem` and its legacy links `Asia/Tel_Aviv` and `Israel`) suggest Palestine; a device in Jerusalem should not suggest Syria. To undo it, empty the generator's `EXCLUDED`, `RENAMED` and `REASSIGNED` constants and regenerate.

**Owner decision (2026-12-27):** a form does not ask for a postal code in a country that has none, such as Syria. The list names these countries in `withoutPostalCodes`. `usesPostalCode()` in [countries.mjs](../frontend/shared/countries.mjs) tells a form whether to show the field, and the server keeps no code for them, whatever is sent. Everywhere else the code is optional. Saved addresses and placed orders are not changed.

The field is hidden only where two sources agree that there is nothing to ask:

- Google's [libaddressinput](https://github.com/google/libaddressinput), at one fixed commit, has no `%Z` in the country's address format. That is so for 69 countries.
- The [Universal Postal Union](https://www.upu.int/UPU/media/upu/documents/PostCode/General-Addressing-Issues.pdf) (chapter 1, read on 2026-12-27) lists the country as one that does not require postal codes, or as one with a single code for the whole place. That is so for 50 and 6 of these 69.

The other 13 have postal codes by the Union, so the owner approved to show the field as optional there: Palestine, Djibouti, Ghana, Uganda, Panama, Malawi, Congo (Kinshasa), Guyana, Timor-Leste, Kiribati, Saint Lucia, Saint Kitts and Nevis, and Montserrat. The generator names them in `WITH_CODES_BY_UPU`. 56 countries remain without the field.

The Union's document lists Gabon and the Comoros both with and without postal codes. They stay among the 56.
