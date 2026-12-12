# Geolocation.getCurrentPosition()

Source: https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition (MDN source: https://github.com/mdn/content/blob/main/files/en-us/web/api/geolocation/getcurrentposition/index.md)
Retrieved: 2026-12-12

```js
getCurrentPosition(success)
getCurrentPosition(success, error)
getCurrentPosition(success, error, options)
```

- `success` receives a `GeolocationPosition`; `error` receives a `GeolocationPositionError` (codes 1 PERMISSION_DENIED, 2 POSITION_UNAVAILABLE, 3 TIMEOUT).
- `options`:
  - `maximumAge`: "maximum age in milliseconds of a possible cached position that is acceptable"; `0` forces a fresh fix.
  - `timeout`: max ms; "The default value is Infinity" — always set one.
  - `enableHighAccuracy`: better fix but "slower response times or increased power consumption".
- Requires a **secure context** and may be blocked by the `geolocation` Permissions-Policy. Permission state can be read via the Permissions API (`navigator.permissions.query({ name: "geolocation" })`).

**Not used in v1 (D18): fans pick a city instead, and `Permissions-Policy` sets `geolocation=()`. Keep this for the later "Bars near me" feature.**

WatchParty UX (later): ask only after the user taps "Bars near me" (never on load); options `{ enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }` (bar-level precision is enough); on denial or timeout fall back to a neighborhood/ZIP picker (Brickell, Wynwood, Fort Lauderdale…) — never a dead end.
