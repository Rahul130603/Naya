# Product availability

Open Admin > Store Catalog > Edit product. Enable Out of stock and save. Clear the checkbox to allow purchases again. New products also support the checkbox.

Availability overrides are stored in PlatformSetting by product ID. Public storefronts refresh every 10 seconds. Unavailable products stay visible with an Out of stock button, cannot be added or bought, and are excluded from cart totals. The checkout API rejects unavailable products. Retries for an already saved receipt still return that receipt even if availability changed afterward.

No schema migration or additional database grant is needed with the current production PlatformSetting ownership. Customer order persistence still uses the existing PatientActivity grants.

The existing product catalog content uses browser storage. Availability is synchronized across devices for matching product IDs. This change does not migrate custom product images, descriptions or pricing to a shared catalog.

Check stock changes from a second browser, confirm existing cart items become unavailable, confirm checkout rejects stale requests, then clear the checkbox and verify Add to Bag works again.
