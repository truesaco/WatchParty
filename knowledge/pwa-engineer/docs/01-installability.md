# Making a PWA installable (manifest + HTTPS) and the Chromium install criteria

Sources:
- https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable (MDN source: https://github.com/mdn/content/blob/main/files/en-us/web/progressive_web_apps/guides/making_pwas_installable/index.md)
- https://web.dev/articles/install-criteria (Pete LePage, last updated 2024-09-19)
Retrieved: 2026-12-12

## Manifest (MDN)

- "For a web app to be a PWA it must be installable, and for it to be installable it must include a manifest." Link it from **every** page: `<link rel="manifest" href="manifest.json" />`.
- Chromium (Chrome, Samsung Internet, Edge) requires:
  - `name` or `short_name`
  - `icons` "must contain a 192px and a 512px icon"
  - `start_url`
  - `display` and/or `display_override`
  - `prefer_related_applications` "must be `false` or not present"
- Recommended: an `id` ("Always include an `id`").
- "it must be served using the `https` protocol, or from a local development environment using `localhost` or `127.0.0.1`".
- A service worker is **not** an installability requirement in MDN's text ("While not a requirement for a PWA to be installable, many PWAs use service workers to provide an offline experience").

## Chrome criteria for `beforeinstallprompt` (web.dev)

- Not already installed.
- User engagement: "clicked or tapped on the page at least once" and "spent at least 30 seconds viewing the page, at any time".
- HTTPS.
- Manifest with `short_name` or `name`; `icons` with 192px and 512px; `start_url`; `display` one of `fullscreen`, `standalone`, `minimal-ui`, `window-controls-overlay`; `prefer_related_applications` absent or `false`.

## Where installation is possible (MDN)

- Android: "The only browsers that install PWAs as WebAPKs are Chrome on devices with Google Mobile Services (GMS), and Samsung Internet on Samsung devices." Others add a browser-badged shortcut.
- iOS: "On iOS 16.3 and earlier, PWAs can only be installed with Safari." "On iOS 16.4 and later, PWAs can be installed from the Share menu in Safari, Chrome, Edge, Firefox, and Orion." There is no `beforeinstallprompt` on iOS: show a short "Share → Add to Home Screen" hint instead.
- Desktop: Chromium installs manifest apps; Safari 17+ (macOS Sonoma) "Add to Dock"; "Firefox does not support installing PWAs using a manifest file."
