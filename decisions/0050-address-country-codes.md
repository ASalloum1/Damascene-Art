# 0050. Save customer countries as ISO 3166-1 alpha-2 codes

Accepted 2026-12-21 for [country selection](https://github.com/ASalloum1/Damascene-Art/issues/374).

A misspelling can hide the refused delivery action. New and edited customer addresses and inline checkout therefore require an uppercase code from [the shared list](../backend/resources/countries.json). Checkout with a saved address copies its country unchanged. Do not migrate old free text or guess corrections. Display that text verbatim. On edit, match a known Arabic or English name or leave the selection empty. Existing domestic spellings and the blank legacy default remain valid for [refused delivery](0044-refused-delivery.md).

Use the device time zone only to suggest a new address, with Syria as the fallback. An incorrectly configured device can suggest the wrong country. The customer's choice wins. IP lookup can follow a VPN and geolocation would need permission.

[The generator](../tools/generate-countries.mjs) reads IANA [iso3166.tab](https://data.iana.org/time-zones/tzdb/iso3166.tab), [zone.tab](https://data.iana.org/time-zones/tzdb/zone.tab) and installed tzdata.zi links, including [legacy names](https://data.iana.org/time-zones/tzdb/backward). Each zone.tab row identifies one country. zone1970.tab can group several. Names come from Node Intl.DisplayNames. The first snapshot uses tzdb 2026f and CLDR 48. Review changes to names against preview shipping rate keys before refreshing. Bundling one snapshot keeps server validation and both languages in sync without runtime requests.

**Owner decision (2026-12-21):** the generator leaves out IL and names PS «فلسطين» / "Palestine" instead of CLDR's «الأراضي الفلسطينية» / "Palestinian Territories". Device zones that tzdb maps to IL (`Asia/Jerusalem` and its legacy links `Asia/Tel_Aviv` and `Israel`) suggest Palestine; a device in Jerusalem should not suggest Syria. To undo it, empty the generator's `EXCLUDED`, `RENAMED` and `REASSIGNED` constants and regenerate.

**Owner decision (2026-12-27):** a form does not ask for a postal code in a country that has none, such as Syria. The list names these countries in `withoutPostalCodes`. `usesPostalCode()` in [countries.mjs](../frontend/shared/countries.mjs) tells a form whether to show the field, and the server keeps no code for them, whatever is sent. Everywhere else the code is optional. Saved addresses and placed orders are not changed.

The generator takes the fact from Google's [libaddressinput](https://github.com/google/libaddressinput), at one fixed commit: a country has postal codes when its address format holds `%Z`. That leaves 69 countries without them. [GeoNames](https://download.geonames.org/export/dump/countryInfo.txt) lists a code format for 21 of these 69, among them the Emirates, Hong Kong and Palestine. We follow Google's data, which is made for address forms; the city and the street still go with the parcel.
