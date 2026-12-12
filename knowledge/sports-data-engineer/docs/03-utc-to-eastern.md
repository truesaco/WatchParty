# Converting UTC kickoff to America/New_York with Intl.DateTimeFormat

Source: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat/DateTimeFormat (MDN source: https://github.com/mdn/content/blob/main/files/en-us/web/javascript/reference/global_objects/intl/datetimeformat/datetimeformat/index.md)
Retrieved: 2026-12-12

## Facts from MDN

- Signature: `new Intl.DateTimeFormat(locales, options)`.
- `timeZone`: "The time zone to use. Can be any IANA time zone name, including named identifiers such as `"UTC"`, `"America/New_York"`, and `"Etc/GMT+8"`". Default is the runtime's time zone — so on a server (UTC) or a phone in another zone you **must** pass `timeZone` explicitly.
- Component options: `weekday` (`"long"|"short"|"narrow"`), `month`, `day`, `hour` (`"numeric"|"2-digit"`), `minute`, `timeZoneName` (`"short"` gives `EST`/`EDT`).
- `hourCycle`/`hour12` control 12 vs 24 h; the locale decides by default (`en-US` → 12 h).

## WatchParty rules

1. Parse `strTimestamp + "Z"` → `Date` (an instant).
2. Store `kickoff_utc timestamptz` in Postgres.
3. Display with `timeZone: "America/New_York"`; locale `en-US` or `es-US`.
4. Group by Eastern calendar date: `new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d)` → `YYYY-MM-DD`.
5. DST is handled by Intl: 14:00Z is 9:00 AM EST in December and 10:00 AM EDT in July. Test both sides of each switch.
