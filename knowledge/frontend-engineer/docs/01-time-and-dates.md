# Showing kickoff times: Intl.DateTimeFormat and the <time> element

Sources:
- https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat/DateTimeFormat (MDN source: https://github.com/mdn/content/blob/main/files/en-us/web/javascript/reference/global_objects/intl/datetimeformat/datetimeformat/index.md)
- https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/time (MDN source: https://github.com/mdn/content/blob/main/files/en-us/web/html/reference/elements/time/index.md)
Retrieved: 2026-12-12

## Intl.DateTimeFormat

- `new Intl.DateTimeFormat(locales, options)`; `timeZone` accepts IANA names such as `"America/New_York"`. Without it the device zone is used — always pass it (WatchParty shows Eastern time to everyone, decision in docs/02).
- Useful options: `weekday` (`"short"`), `month`, `day`, `hour: "numeric"`, `minute: "2-digit"`, `timeZoneName: "short"` (EST/EDT).
- Locale `"es-US"` gives Spanish month/day names with US conventions. Create formatters once and reuse them (construction is the slow part).

## <time>

- "represents a specific period in time. It may include the `datetime` attribute to translate dates into machine-readable format".
- Valid `datetime` values include a date `2011-11-18`, a time `14:54`, a local date-time `2011-11-18T14:54:39`, a global date-time with zone `2011-11-18T14:54:39.929Z` or `…-04:00`, and durations `PT2H30M`.
- MDN example: `<p>The concert starts at <time datetime="2018-07-07T20:00:00">20:00</time>.</p>`

WatchParty: `<time datetime="2026-12-13T14:00:00Z">Sun, Dec 13, 9:00 AM EST</time>` — machine value in UTC, visible text in Eastern.
