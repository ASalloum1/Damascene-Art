# 0048. Draw branch maps with MapLibre and OpenFreeMap, and give directions through a Google Maps link

- **Status:** Accepted on 2026-12-20, during the owner's grilling of the customer branches map page.
- **Scope:** The customers' branches page and the branch location field in the Admin store window.

## Context

Customers need to see where each active **Branch** is and get directions to it. The map shows several branches, each with our own card.

Google's map products cannot be used:

- The [Maps JavaScript API](https://developers.google.com/maps/get-started) and the [Maps Embed API](https://developers.google.com/maps/documentation/embed/get-api-key) need a key from a Cloud project with billing enabled.
- Google's Maps Platform terms list Syria as a [Prohibited Territory](https://cloud.google.com/maps-platform/terms/maps-prohibited-territories).
- An Embed API map shows only [one place of our own](https://developers.google.com/maps/documentation/embed/embedding-map).

## Decision

- **Map:** [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/) with [OpenFreeMap](https://openfreemap.org/) vector tiles.
  - OpenFreeMap needs no key and no registration, has no view limit, and allows commercial use.
  - Its labels can follow the interface language, and it has a dark style for the dark theme.
  - Load the map library only on pages that show a map.
  - Keep the map's attribution visible.
- **Directions:** a [Google Maps URL](https://developers.google.com/maps/documentation/urls/get-started) to the branch coordinates: `https://www.google.com/maps/dir/?api=1&destination=<lat>%2C<lng>`.
  - The link needs no key, account or billing.
  - On a phone it opens the Google Maps app when installed, and the route starts from the customer's location.
  - The button uses text, not Google's logo.

## Consequences

- Neither OpenFreeMap nor any other free tile service promises availability. OpenFreeMap can be self-hosted later.
- On 2026-12-20 the owner opened a MapLibre page with OpenFreeMap tiles and a Google Maps directions link on a phone in Syria. Both loaded, with street names in Arabic and English. This was one phone on one network.
- A future Content-Security-Policy must allow the tile host and MapLibre's worker.

## Alternatives rejected

- **Google Maps JavaScript API or Embed API:** they need billing, Syria is a prohibited territory, and the Embed API shows one place.
- **Leaflet with OpenStreetMap's standard tiles:**
  - Labels are drawn in the local language, so the English interface shows Arabic street names.
  - There is no dark style.
  - The [tile policy](https://operations.osmfoundation.org/policies/tiles/) allows blocking a site without notice.
- **Keyed free plans (MapTiler, Stadia, CARTO, Mapbox):** each needs an account or key, and MapTiler's and Stadia's free plans exclude commercial use.
