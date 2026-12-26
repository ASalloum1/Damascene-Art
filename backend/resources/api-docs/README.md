# The viewer of the API reference

`vendor/redoc.standalone.js` is Redoc 3.3.0 as published on npm (`redoc@3.3.0`, file
`bundles/redoc.standalone.js`), unchanged, under the MIT licence in `vendor/redoc.LICENSE`. It is kept
here so that `/docs/api` opens without internet, in a folder named `vendor` because the scans of our own code
skip that name. The page turns its telemetry off, and the page's
Content-Security-Policy lets the browser ask no other server.

To take a newer version, replace both files from the package, read its release notes, and open the page
with the network off before committing.
