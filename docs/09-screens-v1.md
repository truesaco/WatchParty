# 09 — Screens v1 (buildable spec)

Owner: Wren (UX). Binding: `docs/decisions.md` D1–D24 and `docs/plans/2026-12-13-v1-build.md`. Auth detail and copy: `docs/08-auth-flows.md`. All strings are keys in `src/i18n/en.json` and `es-US.json` (flat dotted keys, `t('key', { vars })`). Visual styling is Sable's (`src/styles/`). Design width 390 px; works at 320 px and 200% zoom. Spanish runs ~30% longer: wrap, never truncate.

## 0. Shared shell and rules

**Header** (`<header>`, sticky, glass allowed): logo/wordmark (link to `/`), then `<nav aria-label>` with **Matches** (`nav.matches`), **For bars** (`nav.forBars`), and one account slot: **Log in** (`nav.login`) when signed out, **Account** (`nav.account`) when signed in. Owners also see **My venue**, admins also see **Admin** (`nav.myVenue`, `nav.admin`). At 390 px the logo sits on row 1 and the nav links on row 2 as equal-width 44 pt targets (max 5 links, no overflow menu). Current page link has `aria-current="page"` plus a visible non-colour mark (underline or bar).
Doc 08 said bottom tabs; the brief fixes a header, so there is no bottom tab bar in v1. Primary page actions still sit in the bottom third where the page allows (see each route).

**Footer** (`<footer>`, `<nav aria-label>`): How it works, For bars, Resources, then the credit link "Match data from TheSportsDB" (`footer.credit`, opens `https://www.thesportsdb.com` in a new tab, text says so for screen readers), then the language toggle (`lang.label`: English / Español, a `<button aria-pressed>` pair; sets `<html lang>` and stores the choice in `localStorage`).

**Global**
- `Skip to content` link first in tab order (`nav.skip`) to `<main id="main">`.
- Every page: one `<h1>`. On route change focus moves to the `<h1>` (`tabindex="-1"`) and `<div role="status" aria-live="polite">` announces `a11y.page` ("{title}"). Title in `document.title` as "{h1} · WatchParty".
- Fans never need an account (doc 08 §1). Auth errors never block Matches or Match pages.
- Times: `<time datetime="…Z">`, shown in `America/New_York` through `src/lib/time.ts`, always followed by the text "ET" (`time.et` = "{time} ET", e.g. "9:00 AM ET"). Day headings: "Today", "Tomorrow" (computed in ET), then "Sun, Dec 13". Never show the viewer's local zone.
- Offline banner (`status.offline`, `role="status"`, under the header) when `navigator.onLine` is false. Cached matches still show with `status.offlineUpdated`. Venues, auth, owner and admin need a connection and say so on the screen.
- Update banner (`pwa.update` + button `pwa.reload`) appears as a status strip above the footer when a new service worker waits.
- Install hint (`install.*`): shown **once**, from the **second visit**, never on first load, hidden in standalone mode. iOS: a card "Add WatchParty to your Home Screen. Tap Share, then Add to Home Screen." with "Not now". Android: our button "Install app" from `beforeinstallprompt`. Dismiss is remembered. It sits at the bottom of the Matches page content, not over it.
- Buttons start with a verb. Targets ≥ 44×44 CSS px. Visible `:focus-visible`. No meaning by colour alone. Icons `aria-hidden="true"`. Sheets: `role="dialog" aria-modal="true"`, trap focus, Esc closes, focus returns to the opener, solid surface under form fields, only one sheet at a time.
- Skeletons for loading (with a visually hidden "Loading…" in a status region). Anything longer than 1 s has words.
- Generic fetch error (`common.error`) always has a "Try again" button (`auth.btn.tryAgain`).
- Unknown route: `/*` shows `notFound.title`, body, and button "Go to matches".
- Contact: v1 has **no contact channel defined**. Every "Contact us" uses one constant `CONTACT_HREF` (mailto or URL). Until the project lead sets it, render the text without a link. Flagged in the hand-off.

## 1. `/` Matches

**Purpose.** Pick a match. First screen, no account, no prompts.

**Layout (top to bottom)**
1. `<h1>` "Matches" (`home.title`) and a one-line subtitle (`home.subtitle`).
2. Competition filter: `<div role="group" aria-label="Competition">` of capsule buttons in one horizontally scrollable row: **All** + one per league present in the data (names exactly as the API gives them). `<button aria-pressed>`. Selected state = filled + check mark, not colour only. Stored in the URL as `?league=<id>` so Back restores it. Default All. Row scrolls; the selected chip scrolls into view.
3. Updated line: "Updated 9:12 AM ET" (`home.updated`).
4. Results, grouped **league → day**. Each league: `<section aria-labelledby>` with `<h2>` league name; inside, each ET day: `<h3>` day heading and a `<ul>` of match cards. In a single-league view the same structure applies (one `<h2>`).
5. Install hint (when due), then footer.

**Match card** (`<li><article>`): the whole card is one link target ≥ 44 pt tall. Contents: home badge + name, "vs", away badge + name (`alt=""` badges, names printed), kickoff `<time>` with "ET", and a **Postponed** text tag when `postponed` (`home.postponed`, kickoff replaced by "Date to be confirmed", `home.tbc`). Link accessible name = its visible text, "{home} vs {away} {time} ET Find bars" (WCAG 2.5.3; the day comes from the `<h3>` above; `home.cardLabel` is unused). Visible text on the trailing edge: "Find bars" with a chevron (`home.findBars`). Badge fails to load: show the team name only (no broken image).

**Directions in ≤ 3 taps:** launch → tap match (1) → tap Directions on the first bar (2).

**States**
| State | Behaviour |
|---|---|
| Loading | 6 skeleton cards under real chip row. Status text "Loading matches…". |
| Empty (no matches at all) | `home.empty.title/body`: "No matches coming up yet. Check back soon." |
| Empty (league has none) | `home.emptyLeague.title/body` + button "Show all competitions". |
| Error | `common.error` + "Try again". Keep chips. |
| Offline | Offline banner, cached list, "Updated {time} ET" from the cache date. No cache: `home.offlineNone` "You're offline and nothing is saved yet." |
| Signed out / role | No difference. |

**Accessibility.** Landmarks: header, nav, main, footer. Heading order h1 → h2 league → h3 day. Chip group announces "Premier League, pressed". Focus order = visual order: chips, then cards top to bottom. Match list is a real list per day.

## 2. `/match/:id` Match and bars

**Purpose.** See the bars showing this match in my city and tap Directions.

**Layout**
1. Back link "All matches" (`match.back`, link to `/` keeping `?league`).
2. `<h1>` "{home} vs {away}" with badges (`alt=""`), league name (text), kickoff `<time>` "Sun, Dec 13, 9:00 AM ET". Postponed tag if needed.
3. `<h2>` "Bars showing this match" (`match.barsTitle`), then **City** `<select>` with visible `<label>` (`match.city.label`), default "All cities" (`match.city.all`), options from `rpc('venue_cities')`. No location prompt on load; "Near me" asks only after a tap (D25). Selection kept in `?city=`. Changing it re-queries `rpc('venues_for_match', { p_match, p_city })` and announces the count in a status region ("3 bars", `match.count.*`). Select is in the top half but is not the primary action.
4. Venue list `<ul>`: **Featured first (server order), then by name.** No client re-sorting.
5. Footnote when any Demo venue shows: "Venues marked Demo are made-up examples." (`venue.demo.note`).
6. Owner nudge at the end: "Are you a bar owner? List your bar" (link to `/for-bars`).

**Venue card** (`<li><article>`, opaque surface), top to bottom:
- `<h3>` venue name. Next to it, text badges: **Featured** (`venue.featured`) when featured, **Demo** (`venue.demo`) when `is_demo`. Badges are words with an optional icon.
- City line and address text (always shown as text, `<address>`).
- **Sound line:** icon (`aria-hidden`) + text "Sound on" or "Sound off" (`venue.sound.on/off`). Never an icon alone.
- **Special**: label "Special" (`venue.special`) + the text (plain text, never HTML), only if present.
- Actions row (bottom of the card, ≥ 44 pt, equal width, wraps): **Directions** primary (`venue.directions`), **Call** (`venue.call`, `tel:`, only if phone), **Website** (`venue.website`, only if the URL protocol is `http:` or `https:`, `rel="noopener noreferrer" target="_blank"`, D21.2).
- Directions `href` = `https://www.google.com/maps/dir/?api=1&destination=` + `encodeURIComponent("{address}, {city}, FL")`, `target="_blank" rel="noopener noreferrer"`. Accessible name "Directions to {name}, opens Maps" (`venue.directions.label`). Call: "Call {name}" (`venue.call.label`). Website: "Website of {name}, opens in a new tab" (`venue.website.label`).
- VoiceOver reading order: name → Featured → Demo → address → sound → special → Directions → Call → Website.

**States**
| State | Behaviour |
|---|---|
| Loading | Match header from the cached match list at once; 3 skeleton venue cards. |
| Empty (All cities) | `match.empty.title/body`: "No bars have listed this match yet. Know one? Tell them about WatchParty." plus link `match.empty.cta` "Are you a bar owner? List your bar". |
| Empty (one city) | `match.emptyCity` "No bars in {city} are showing this match." + button "Show all cities" (`match.empty.showAll`). |
| Error (venues) | `match.error` + "Try again". Match header stays. |
| Offline | Match header from cache; venue area says `match.offline` "You're offline. Bars need a connection." + "Try again". Never show stale venues. |
| Match not found | `match.notFound.title/body` + "Go to matches". |
| Signed out / role | No difference. |

**Accessibility.** h1 → h2 → h3 per venue. Count announced politely. Select has a visible label. Link names say where they go (above).

## 3. `/auth/*` Sign in

Full spec, wireframes and every error: **`docs/08-auth-flows.md`** (§4 screens, §6 errors, §7 accessibility, §8 copy). Summary for building:

| Route | h1 | Primary action (bottom third) | Notes |
|---|---|---|---|
| `/auth/login` | Log in | Log in; below it "or" and Continue with Google (same size) | Links: Forgot password?, New here? Create an account. |
| `/auth/signup` | Create your account | Create account; Continue with Google | Hint "12 or more characters. A passphrase works." visible before typing. |
| `/auth/forgot` | Reset your password | Send reset link | Same sent message for any address; cooldown with countdown text. v1 limit (D23): mail reaches team members only. |
| `/auth/reset` | Choose a new password | Save new password | Token used only on submit; expired state replaces the form. |
| `/auth/callback` | (status only) Signing you in with Google… | none | `role="status"`; after 10 s "This is taking longer than usual." + Try again. |

Also: login and signup open as a **sheet** from "List your bar" (intro `auth.sheet.listBar`) and when a session ends mid-task (`err.session`). Return-to is a same-origin path only. Route guard: a signed-out visit to `/owner` or `/admin*` shows the Log in screen at that URL, then continues. Auth is network-only: offline shows `err.offline` and keeps the form.

## 4. `/account`

**Purpose.** See who I am, log out, start listing a bar.

**Signed out:** h1 "Account", body `account.signedOut.body`, buttons (stacked, bottom third): List your bar, Log in, Create account, Continue with Google, plus the language toggle row.
**Signed in (fan):** h1 "Account"; header block with initials avatar (`aria-hidden`) + `display_name` (plain text) + "Signed in as {email}"; card "Create your venue" with button (`account.createVenue.*`) → `/owner`; **Ways you sign in** row (`<dl>`: "Password, Google", help line with link to `/auth/forgot`); Language row; **Log out** (plain style, last, away from the main actions).
**Owner:** the card becomes a "My venue" row with status text Pending approval / Live / Hidden (link to `/owner`). **Admin:** a row "Admin" (link to `/admin`) and role line "Admin".

| State | Behaviour |
|---|---|
| Loading session | Skeleton in the account area only. Never flash signed-out to a signed-in person. |
| Profile read failed | Treat as fan, retry once. Don't show owner/admin rows until the role is known. |
| Offline | Signed-in info from the session; actions that need network show `err.offline`. |
| After log out | Stay on Account, announce `status.loggedOut`. If on `/owner` or `/admin*`, go to `/`. |

**Accessibility.** `<h2>` per block. Log out is a `<button>`. No Google profile image (CSP). Language toggle is `aria-pressed` buttons.

## 5. `/owner` My venue

**Purpose.** Create my venue, then pick the matches I show. Two stages on one route.

**Guards.** Signed out → Log in screen (intent `list-bar`). Signed in, any role → page. (A fan creating a venue becomes owner, doc 08 §5.) Role unknown → skeleton. Offline → `owner.offline` "You're offline. Changes need a connection." with the form kept.

### 5a. No venue yet: Create venue form
h1 "Create your venue" (`owner.create.title`), intro `owner.create.intro` ("Tell us about your bar. We check every new venue, usually within 24 hours."). Single column, visible labels, one error line under each field:

| Field | Control | Rules |
|---|---|---|
| Bar name (`owner.field.name`) | text, `autocomplete="organization"` | required, ≤ 80 |
| Street address | text, `autocomplete="street-address"` | required |
| City | text with suggestions of known South Florida cities (`autocomplete="address-level2"`); free text allowed | required |
| Phone (optional) | `type="tel"`, `autocomplete="tel"` | optional |
| Website (optional) | `type="url"`, `autocomplete="url"` | must start with `http://` or `https://` (D21.2), error `owner.err.website` |
| Sound default | one checkbox "We usually play the match sound" (`owner.field.sound`), hint "You can change it for each match." | default **on** |

Primary button "Submit for review" (`owner.btn.create`), bottom third; Cancel link above it is not needed (back link "Account"). Submit: button shows "Saving…", `aria-busy`. Errors: first invalid field gets focus; server failure `err.network` / `err.generic` in a `role="alert"` above the form. Success: role refreshes to owner, page switches to 5b with focus on the status card heading and a polite "Venue sent for review."

### 5b. Venue exists
1. `<h1>` the venue name, with a **status card** (`<section>`): text status and one sentence.
   - Pending: **Pending approval** + `owner.status.pending.body` ("We're checking your venue. You can pick matches now. Fans will see them after we approve it, usually within 24 hours.")
   - Live: **Live** + `owner.status.live.body`.
   - Hidden: **Hidden** + `owner.status.hidden.body` ("Your venue is hidden, so fans can't see it. Contact us to find out why.")
   - Demo venues show the **Demo** badge. Status is words, never colour only.
2. `<h2>` "Your matches" (`owner.matches.title`), intro "Switch on the matches you're showing." Competition `<select>` (`home.league.label`, default All).
3. List grouped by ET day (`<h3>`), one row per upcoming match: teams, kickoff `<time>` ET, and a toggle **We're showing this** (`<button role="switch" aria-checked>` named "We're showing this: {home} vs {away}" (visible label + visually hidden match name, WCAG 2.5.3), 44 pt).
4. Turning a toggle on expands that row in place (no sheet) with: **Sound** radio pair "Sound on / Sound off" (default = venue setting), **Special (optional)** textarea, counter "{count} of 280" (`aria-describedby`), the terms checkbox "We have the right to show this broadcast publicly." (`owner.terms`, required, error `owner.err.terms`), and **Save** (`owner.btn.save`). Save target ≥ 44 pt; status "Saved." (`owner.saved`, polite). Target time: ≤ 30 s from toggle to Save.
5. Turning a saved listing off asks `owner.remove.title/body` ("Remove this match? Fans will no longer see your bar for it.") with **Remove** (destructive style, not primary) and **Keep it**; result "Removed from your list." Never remove without confirming.
6. Quiet Featured card after the first listing: `owner.featured.card` ("Want to appear first? Featured spots are set up by WatchParty.") with link "See Featured" → `/for-bars`.

| State | Behaviour |
|---|---|
| Loading | Skeleton status card + 5 skeleton rows. |
| Empty matches | `owner.matches.empty` "No upcoming matches yet. Check back soon." |
| Save error | Row-level `role="alert"` (`err.network`), values kept. |
| Session ends | Sheet `err.session`, draft kept in memory, continue after login. |
| Offline | Banner, toggles still show, saves blocked with `err.offline`. |
| Wrong role | Admins may open it (shows their own venue or the create form). Nothing else blocked. |

**Accessibility.** Toggle names include the match. Expanding a row moves focus to its first field; collapsing returns focus to the toggle. Counter announced on limit only (`owner.err.special.long`).

## 6. `/admin` Admin

**Purpose.** Approve venues, set Featured, add a missing match.

**Guard order.** (1) Signed out → Log in screen. (2) Role loading → skeleton. (3) Signed in, role not admin → h1 "Admin", `admin.notAdmin` "This page is for admins." and a link to Matches. (4) Role admin but not a Google session (D23) → `auth.admin.needsGoogle` "Sign in with Google to open admin pages" with the **Continue with Google** button. (5) Admin + Google → page. The database enforces this too; the UI only follows.

**Layout.** `<h1>` "Admin"; link "Agent Console" (→ `/admin/agents`); a two-item segmented control **Venues | Matches** (`<button aria-pressed>` group, state in `?tab=`).

### Venues tab
- `<h2>` "Waiting for approval" (`admin.pending.title`) with count. Each pending venue card: name, address, city, phone, website (link only if `http(s)`), owner name (`profiles.display_name`; the email lives in `auth.users`, which the browser cannot read), Demo badge if any; buttons **Approve** (primary) and **Hide** (secondary, destructive style not primary). Hide asks `admin.hide.confirm` "Hide {name}? Fans will stop seeing it." with Hide / Cancel. Result is announced ("{name} approved.", `admin.approved`).
- `<h2>` "All venues" (`admin.all.title`): search-free list sorted by name; each row shows status as text (Pending, Live, Hidden), Featured state as text, and an expandable "Manage" area (`<details>`-style button, 44 pt):
  - **Featured** switch (`role="switch"`, text "Featured is on / off").
  - **Featured until (optional)** `type="date"` (ET date, end of that day), hint "Leave empty for no end date." Disabled when Featured is off.
  - **Save** and, for hidden venues, **Show again**.
  - Demo venues show the Demo badge.
- Empty pending: `admin.pending.empty` "No venues are waiting. Nice work." 

### Matches tab: add a match by hand (D8)
`<h2>` "Add a match by hand". Fields: **Competition** select (leagues in data), **Home team** text, **Away team** text, **Kickoff date** `type="date"`, **Kickoff time (ET)** `type="time"`, hint "Times are Eastern Time (ET)." Button **Add match** (`admin.btn.addMatch`), bottom third. Success: "Match added. It shows on the Matches page." + form reset, focus on the status. Errors beside the field (`admin.err.teams`, `admin.err.kickoff`). Below it, the next 10 manual matches (read-only list) so the admin sees what exists.

| State | Behaviour |
|---|---|
| Loading | Skeleton cards. |
| Error | `common.error` + Try again. |
| Offline | `err.offline`; lists from memory stay, actions blocked. |
| Save error | Card-level `role="alert"`. |

**Accessibility.** Keyboard-only complete (admin screens are keyboard-tested). Each Approve/Hide button's name includes the venue ("Approve {name}", `admin.btn.approve.label`). Switches named "Featured for {name}".

## 7. `/admin/agents` Agent Console (v1: chat and Approve off, D20)

**Purpose.** See the team and the deploy budget. Chat and Approve are shown but off until the keys exist.

**Guard.** Same five steps as `/admin` (signed out, loading, not admin, password-session admin → `auth.admin.needsGoogle`). Data from `GET /api/agent-list` (needs the Bearer token).

**Layout (390 px, top to bottom)**
1. `<h1>` "Agent Console".
2. **Banners** (plain text boxes with an icon `aria-hidden`; static info, not live regions). Shown when `features.chat === false` and `features.approve === false` independently:
   - **Chat is off: no Claude API key** (`console.chatOff`).
   - **Approve is off: no GitHub token** (`console.approveOff`).
3. **Deploys left** (`<section>`, `<h2>` "Deploys this month" `console.deploys.title`): a text line "{left} of {limit} deploys left this month" (`console.deploys.left`, `left = limit − used`), a meter `<meter min=0 max=limit value=used>` with the line "Approve stops after {stop} deploys." (`console.deploys.stop`). Always readable as text. When `deploys.source === 'approvals'`: add "Counting approvals only: deploy log not verified" (`console.deploys.approvalsOnly`, D24). At `used >= stop_at`: "Approve is paused for this month." (`console.deploys.paused`).
4. `<h2>` "The team" (`console.agents.title`) and "{count} agents" (`console.agents.count`). **14 agent cards** in a single column, `<ul>`, each `<li><article>`: `<h3>` name; text model tag (`opus` / `sonnet` / `haiku`, `console.agent.model` "Model: {model}"); personality sentence (plain text); one-line description (plain text); **Skills** chips (`<ul>`, text only, wrap; label `console.agent.skills`). Chips are not buttons in v1. Name, model and personality come from the response, rendered as text only (never HTML).
5. `<h2>` "Chat" (`console.chat.title`): panel with `role="log" aria-live="polite" aria-label="Agent chat"` (empty, shows "No messages yet." `console.chat.empty`), an agent picker `<select>` (disabled look), a message `<textarea>` with visible label (`console.chat.label`) and **Send** (`console.chat.send`). Control state: `aria-disabled="true"` plus `readonly` on the textarea. They stay **focusable**, clicking does nothing, and each is linked by `aria-describedby` to the `console.chatOff` banner id, so a screen reader hears why. (Do not use the `disabled` attribute: it removes the reason from the focus order.) Send is a full-width 44 pt button at the bottom of the panel.
6. `<h2>` "Proposed changes" (`console.proposals.title`): empty text "No proposed changes yet." (`console.proposals.empty`). If proposals exist later, each row has **Approve** (`console.approve`) with the same `aria-disabled` + `aria-describedby` → `console.approveOff` treatment, and a note that Approve commits to `main` and deploys (`console.approve.note`). In v1 render **one** example disabled "Approve" button under the empty text so the control and the reason are visible (`console.approve.demo` helper: "Approve will appear on each proposal.").

| State | Behaviour |
|---|---|
| Loading | 4 skeleton cards, meter skeleton. |
| Error | `console.error` "Couldn't load the agents." + Try again. |
| Offline | `err.offline`; no cached console data. |
| Chat or job 503 (`agent_console_disabled`) | Never surfaced as an error: the banner already explains. If it arrives, show `console.chatOff` again. |
| Features on later | Banners disappear, controls lose `aria-disabled`; no layout change. |

**Accessibility.** Banners come before the controls in focus order. Cards are `<article>`s so VoiceOver can jump by heading. Contrast on disabled controls still ≥ 4.5:1 for their text (they carry information); disabled look comes from a dashed border and the word "off", not low contrast.

## 8. `/how-it-works`

h1 "How WatchParty works". `<section>` "For fans" (h2) with an ordered list of 3 steps (h3 or `<strong>` + one sentence): 1 Pick a match. 2 Choose your city. 3 See sound, specials and get directions. `<section>` "For bar owners" (h2), ordered list: 1 Create your account and venue (we approve within 24 hours). 2 Switch on the matches you show, set sound and a special. 3 Fans find you; ask about Featured to appear first. Closing buttons: **Find a match** → `/`, **List your bar** → `/for-bars`. Static, no states except offline (works from the precached shell). Keys `howItWorks.*`.

## 9. `/for-bars`

**Purpose.** Convince an owner and start sign-up.

Layout: h1 "Fill your seats on match day" (`forBars.title`) with a one-sentence promise. h2 "Listing is free": three short bullets (list your matches in 30 seconds; show sound, specials and directions; fans find you by match and city). h2 "Get Featured": Featured bars appear first on a match's bar list with a **Featured** badge. **v1 is manual:** WatchParty switches Featured on for your venue after you arrange it with us; there is no online payment yet. **Price: "Contact us for pricing"** (`forBars.price`, with link to `CONTACT_HREF`). h2 "What we check": we confirm the business exists, usually within 24 hours. Terms line: "When you list a match, you confirm you have the right to show that broadcast publicly. WatchParty doesn't check broadcast rights." (`forBars.terms`). Primary **List your bar** (bottom of the page, full width) → signed out opens the sign-in sheet with `auth.sheet.listBar`, signed in goes to `/owner`.

**Open flag:** no Featured price or term length is decided in `docs/decisions.md` or the `venue-marketplace-product` skill (only "pricing is offline and manual"). Do not invent a number. Needs project lead (via Lucía).

States: static; offline works from the shell; the CTA's sign-in sheet follows doc 08. Accessibility: h1 → h2s, list semantics, the CTA is a `<button>` (sheet) or link (signed in) with the same name.

## 10. `/resources`

h1 "Resources". Sections (h2):
1. **Match data**: "Match schedules and team badges come from TheSportsDB." Link "TheSportsDB (opens in a new tab)" → `https://www.thesportsdb.com`.
2. **Install the app**: two always-open blocks (h3 each) with ordered lists. **iPhone:** Open WatchParty in Safari. Tap Share. Tap Add to Home Screen. Tap Add. **Android:** Open WatchParty in Chrome. Tap Install app, or open the menu and tap Install app. Tap Install.
3. **Privacy**: "You don't need an account to browse. WatchParty never asks for your location. We don't use ad trackers; we count taps on Directions to learn what helps fans, without personal details. If you create an account we keep your email and, for bar owners, the venue details you enter." (`resources.privacy.body`.)
4. **Demo venues**: "Venues marked Demo are made-up examples, not real businesses." 
5. **Help**: "Questions? Contact us." (link to `CONTACT_HREF`, plain text until set).

Flag: no Terms or Privacy policy pages exist (doc 08 §10). The privacy note above is a plain summary, not a legal policy.

## 11. Cross-cutting checklist for QA (manual)
- VoiceOver iPhone Safari and installed PWA, TalkBack, keyboard only (admin), 200% zoom, largest Dynamic Type, 320 px.
- Spanish: no truncation in header nav, chips, buttons.
- Every "Sound on/off", "Featured", "Demo", status, and "ET" is text.
- Disabled console controls announce the reason.
- Copy parity: `node -e` key check in the hand-off.
