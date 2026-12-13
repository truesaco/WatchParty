# 08 — Sign-in and account flows (UX)

Design spec for D22: Supabase Auth with **email + password** and **Continue with Google**. It replaces magic-link. There is no invite, and email confirmation is **off** in v1, so sign-up signs the person straight in. Technical settings (redirect URLs, rate limits, linking) live with `security-engineer` and doc 05. Visual styling is Sable's. Code is Maya's.

Facts marked **(to verify)** are reasoned but untested.

## 1. Principles

1. **Fans never need an account.** Browsing matches, bars and directions works signed out, always. Nothing blocks the first screen.
2. **Ask for an account only when it has value:** list a bar, create a venue, list a match, or open admin.
3. **One auth component, two shells.** The same content shows as a **sheet** (from an entry point inside the app) and as a **full screen** (direct URL, reset email, route guard). Only one sheet at a time.
4. **After sign-in, put the person back** where they were, with what they were doing.
5. **Auth is network-only.** The service worker never caches Supabase Auth calls (doc 04). Offline, the screens say so plainly.

## 2. Roles and what each one sees

| Role | How they get it | After login |
|---|---|---|
| `fan` | Default for every new account (email or Google) | Back to where they were. Account tab shows **Create your venue**. |
| `owner` | After creating a venue | Back to where they were. **My venue** tab appears. |
| `admin` | Set only in the SQL editor (D21.4) | Back to where they were. Account shows an **Admin** link. No special tab. |

Tabs: **Matches · Bars · Account** for fans. Owners add **My venue** (4 tabs, no overflow). "Saved" stays out until it exists. Tabs never hide or disable: the Account tab is always there, signed in or out (HIG: don't hide tab bar buttons).

## 3. Entry points and routes

| Entry | What happens | Presented as |
|---|---|---|
| **List your bar** (Account tab, and the Bars empty state "No bars listed yet – are you a bar owner?") | Signed out: opens the sign-in sheet with the line "Log in or create an account to list your bar." Signed in: goes to Create venue. | Sheet |
| **Account tab**, signed out | Shows Log in, Create account, Continue with Google | Screen (tab root) |
| A signed-out visit to `/owner/*` or `/admin/*` | Route guard shows the auth screen at that URL, then continues to it | Full screen |
| Reset email link | Opens `/auth/reset?token_hash=…&type=recovery` (token not used until the person submits) | Full screen |
| Return from Google | Lands on `/auth/callback` (PKCE) | Full screen (status only) |
| Session ended mid-task | Sheet over the current screen, form values kept | Sheet |

Routes the front end needs: `/auth/login`, `/auth/signup`, `/auth/forgot`, `/auth/reset`, `/auth/callback`. The first three are also reachable as the sheet. The list of allowed redirect URLs for Supabase must include `/auth/reset` and `/auth/callback`: exact production URLs in the one hosted project (no localhost); localhost only in the local stack (doc 05 §7, D23).

**Return-to.** Before leaving the app (Google redirect), save `{ returnTo, intent }` in `sessionStorage`. `returnTo` must be a same-origin path that starts with `/` and not `//` (no open redirect). `intent` is `list-bar`, or empty. After sign-in, read it, clear it, and go there. If it is missing or invalid, go to Matches.

## 4. Screens

Wireframes are plain boxes. The primary button sits in the bottom third.

### 4.1 Log in

```
 ┌──────────────────────────────┐
 │ ▬▬ (grabber)         Cancel  │   sheet only
 │ Log in                  (h1) │
 │ Log in or create an account  │   only when opened from "List your bar"
 │ to list your bar.            │
 │                              │
 │ Email                        │
 │ [ name@example.com         ] │
 │ Password                     │
 │ [ ••••••••          Show ]   │
 │ Forgot password?             │
 │                              │
 │ [        Log in           ]  │  primary
 │ ───────────  or  ──────────  │
 │ [ G  Continue with Google ]  │  same size, secondary style
 │ New here? Create an account  │
 └──────────────────────────────┘
```

Order, top to bottom: heading, fields, "Forgot password?", primary button, "or", Google button, switch link. Both buttons are in the bottom third.

### 4.2 Create account

Same layout. Heading "Create your account". Fields: email, password with the hint "12 or more characters. A passphrase works." shown **before** the person types, not only on error. The only rule is length (minimum 12, security ruling). No uppercase, number or symbol rules, and no strength meter. No confirm-password field: the show-password toggle replaces it. No name field in v1. Primary "Create account". Google button identical. Switch link "Already have an account? Log in". Success: signed in at once (confirmation is off), role `fan`.

### 4.3 Forgot password

Heading "Reset your password", one email field, primary "Send reset link", link back to Log in. After sending, the **same screen** swaps to the sent message with "Send again" (disabled for a short cooldown with a visible countdown in text) and "Back to log in".

**v1 limitation (D23, accepted):** there is no custom SMTP, so Supabase's built-in email reaches only project team members and real users won't receive the reset email. The screen still always shows the neutral "If that email has an account…" message. People who signed up with Google just use Continue with Google.

**Admin pages (D23):** an admin account signed in with a password is not admin in the app. `/admin/*` shows "Sign in with Google to open admin pages" (es-US: "Entra con Google para abrir las páginas de administración") with the Continue with Google button.

### 4.4 Reset password (`/auth/reset`, from the email link)

Decided (security ruling, D22): reset uses a **`token_hash` link, not PKCE**. This is final, not an open question. The email links to `/auth/reset?token_hash=…&type=recovery`. It works in any browser or app that opens the link (iPhone Mail → Safari, Gmail app, desktop), because nothing is stored in the browser that asked for the reset.

The page itself does nothing with the token on load. Email scanners only fetch the page, so they do not use up the link. Show: heading "Choose a new password", one new-password field with the hint "12 or more characters. A passphrase works.", primary "Save new password".

When the person submits, in this order:

1. `verifyOtp({ token_hash, type: 'recovery' })`. This is the first moment the token is used.
2. `updateUser({ password })`.
3. `signOut({ scope: 'others' })`, so other devices are logged out. This device stays logged in.
4. `history.replaceState` removes the query string, so the token is not left in the address bar or history.

On success: "Password updated. You're logged in. Other devices were logged out." and go to Account (or the saved `returnTo`). Announce it in the status region.

States for this screen:

| State | What the person sees |
|---|---|
| Link opened (default) | The new-password form. The token is not checked yet. |
| Submitting | Button "Saving…", disabled, `aria-busy`. |
| `token_hash` missing from the URL, or `verifyOtp` fails (expired, already used, invalid) | The expired state (section 6): title, body, email field, "Send new link". The new-password form is replaced. The typed password is dropped. |
| Password too short | Field error `err.password.short`. The token is **not** used yet if the check fails on the client, so the link still works. |
| Offline or network error | Form-level `err.offline` / `err.network`. Keep the form and the typed password. The link may still work, so offer "Try again". |
| Success | Status message, then go on. |

If `verifyOtp` succeeds but `updateUser` fails (for example the server rejects the password), the person is in a recovery session: keep the form, show the field error, and let them retry. Do not send them to the expired state.

### 4.5 Account tab

Signed out:

```
 Account                    (large title)
 Browse matches and bars without
 an account. Log in to list your bar.
 [ List your bar ]  [ Log in ]
 [ Create account ] [ G Continue with Google ]
```

Signed in (fan):

```
 Account
 Signed in as name@example.com
 ┌────────────────────────────┐
 │ Create your venue          │  card with CTA button
 │ List the matches you show  │
 │ and reach fans in your city│
 │ [ Create your venue ]      │
 └────────────────────────────┘
 Ways you sign in              read-only row
 Password, Google
 Language                      (existing setting)
 [ Log out ]                   plain style, bottom of the list
```

**Header of the signed-in Account screen.** Show an avatar and the `display_name` (if there is one) above the email. The avatar is **initials or a generic person icon**. The Google profile picture is **not shown in v1** (the CSP does not allow it), so never load `avatar_url` or any image from the identity data. Initials come from `display_name`, or from the email if there is no name. The avatar is decorative (`aria-hidden="true"`), because the name is printed next to it. `display_name` is user-controlled, so it is always rendered as **plain text** (never as HTML or Markdown).

**Ways you sign in row.** Read-only in v1: no tap, no chevron, nothing to edit. It lists the sign-in methods from `user.identities` (the `provider` of each): `email` shows as "Password", `google` as "Google". Examples: "Password", "Google", "Password, Google". Order: Password first, then Google. An unknown provider shows its provider name as plain text. Why it exists: Supabase automatically links a Google sign-in to an existing account with the same email, and with confirmation off someone could have pre-registered that email. If the row says "Password, Google" and the person never made a password, they can notice. Add a line under it: "Don't recognize one of these? Reset your password." with "Reset your password" linking to `/auth/forgot`. The row is plain text in a list row (`<dl>` or a list), with the label as the row heading, so a screen reader reads "Ways you sign in: Password, Google".

Owner: the card becomes a **My venue** row with its status (Pending / Live, as text). Admin: an **Admin** row, plus a Role line ("Admin"). Log out is never the primary button. It does not need a confirm dialog (nothing is lost), but it is placed away from the main actions. After log out: stay on Account, show the signed-out state, announce "You're logged out." If the person was on `/owner/*` or `/admin/*`, go to Matches.

While the session loads at launch, show a skeleton for the Account area. Never flash the signed-out state to a signed-in person.

### 4.6 Google button

- **Label:** "Continue with Google" (es-US "Continuar con Google"). It works for both new and returning people, so it is the same on Log in and Create account.
- **Placement:** below the primary button and the "or" divider, same width and height as the primary button (min 44 pt tall), in the bottom third. Never above the email form on a screen where email is the main path, and never smaller than the email button (equal weight).
- **Branding (to verify, could not load developers.google.com in this session):** use Google's official "G" mark unmodified (full colour on a light or neutral button, per their themes) and one of the approved labels ("Sign in with Google", "Sign up with Google", "Continue with Google", or "Sign in"). Check Google's branding guidelines for: allowed themes (light, dark, neutral), minimum button height, padding around the mark, the required button font, and whether the label may be localized. The G is decorative: `aria-hidden="true"`, and the visible text is the accessible name.
- Tapping it saves `returnTo`, then calls `signInWithOAuth({ provider: 'google' })`. Role is `fan` for a new Google user.

## 5. After login

| Who | What happens |
|---|---|
| Any role | Go to saved `returnTo`. Focus moves to that screen's `<h1>`. A polite status says "You're logged in." |
| Fan, intent `list-bar` | Go straight to Create venue (name, address, city, phone, sound default). |
| Fan, no intent | Back where they were. Account shows the **Create your venue** CTA. |
| Owner | Back where they were. **My venue** tab is visible. With intent `list-bar`, go to My venue. |
| Admin | Back where they were. If the guard sent them from `/admin/*`, continue there. |
| Role unknown (profile read failed) | Treat as fan for the UI, retry the profile read once, and never show owner or admin screens until the role is known. The database still enforces everything (RLS). |

After creating a venue the role becomes `owner`: refresh the profile and show the My venue tab and the "Pending approval" state (see `knowledge/ux-designer-apple-hig/examples/02-owner-onboarding.md`).

## 6. Errors and states

Rules: the message sits next to the field or form, in words (not colour alone), and is announced. Keep what the person typed (except never re-fill a password after a failed log in: keep the field, they can retype or show it). Never clear the email.

| Situation | Where | Message key | Notes |
|---|---|---|---|
| Email empty or invalid | Under email | `err.email.required` / `err.email.invalid` | Validate on submit and on leaving the field, not on every key. |
| Password empty (log in) | Under password | `err.password.required` | |
| Password too short | Under password | `err.password.short` | Minimum is **12 characters** (security ruling, D22), set in Supabase and checked in the form too. Length is the only rule. The hint is always visible. |
| Password rejected as weak by the server | Under password | `err.password.weak` | Only if Supabase has stricter rules on. |
| Wrong email or password | Form-level, top of form | `err.credentials` | **Same message for an unknown email and a wrong password.** Offer "Reset your password" link in the message. Never say which part was wrong. |
| Sign-up fails because the email already has an account | Form-level | `err.signup.failed` | **Neutral (security ruling).** Never say the email is taken. Same words for any sign-up failure that is not a field error. Links in the message: "Log in" and "Reset your password". |
| Account was made with Google, person tries a password | Form-level | `err.credentials` | Same generic message. **(to verify)** identity linking behaviour with security-engineer. |
| Offline | Banner at top of the sheet or screen, submit stays enabled | `err.offline` | Check `navigator.onLine` and also handle a failed request. Browsing keeps working. |
| Server unreachable or timeout | Form-level | `err.network` | Keep the form. Show "Try again". |
| Too many tries (rate limit) | Form-level | `err.rate` | Do not say whether the email exists. |
| Anything else | Form-level | `err.generic` | |
| Google cancelled | Back on Log in, form-level | `err.google.cancelled` | Return carries `error=access_denied` or similar **(to verify)**. Tone is neutral, not an error colour alone. Google keeps using PKCE through `/auth/callback`. |
| Google failed (any other error or no session after return) | Back on Log in, form-level | `err.google.failed` | Offer to use email. |
| Reset link expired, used, or invalid (`token_hash` missing, or `verifyOtp` fails on submit) | `/auth/reset` in an expired state | `auth.reset.expired.title/.body` | Show an email field and "Send new link". Do not show the new-password form. The link is only tested when the person submits, so the form shows first and this state replaces it after a failed submit. The sent message is the same neutral `auth.forgot.sent`. |
| Session ended mid-task | Sheet over the screen | `err.session` | Keep drafts in memory. After login, return and continue. |

**Forgot password rule (security): never reveal whether an email has an account.** Whatever the email, after a valid-looking address is submitted show the same sent message (`auth.forgot.sent`). The screen, the timing and the cooldown behave the same. A rate-limit error uses the generic `err.rate`. A Google-only account gets no special message.

**Do not lock fans out of browsing.** Failed logins, rate limits, an expired session or a broken auth service never block the Matches, Match or Bars screens. Auth errors show only inside the auth surfaces.

### Loading and progress

| State | Behaviour |
|---|---|
| Submitting | Button shows its progress text ("Logging in…"), is disabled to stop double taps, keeps its size, has `aria-busy="true"`. Fields stay as they are. |
| Google round trip | `/auth/callback` shows "Signing you in with Google…" in a `role="status"` region. After 10 s add "This is taking longer than usual." and a "Try again" button. |
| Reset email sending | "Sending…" on the button. |
| Session check at launch | Skeleton in the Account area only. The tab bar and content stay usable. |
| Any wait longer than 1 s | Has words, not only a spinner. |

## 7. Accessibility

Targets and Dynamic Type: all controls at least **44 x 44 pt**, including the show-password toggle, links in forms, and the sheet's Cancel. Sizes in `rem`. At the largest Dynamic Type and 200% zoom, buttons wrap their text (never truncate), the layout stays one column, and nothing is cut off at 320 px. Spanish runs about 30% longer than English: design for it.

| Item | Rule |
|---|---|
| Headings | One `<h1>` per screen ("Log in", "Create your account", and so on). On a route or shell change, focus moves to the `<h1>` and a polite live region announces it. |
| Sheet | `role="dialog"`, `aria-modal="true"`, `aria-labelledby` the heading. Focus is trapped, Esc and Cancel close it, and focus returns to the control that opened it. A grabber is decoration. |
| Labels | Every field has a visible `<label>`. No placeholder-only fields. The placeholder is only an example. |
| Email field | `type="email"`, `inputmode="email"`, `autocomplete="email"`, `autocapitalize="none"`, `spellcheck="false"`. |
| Password, log in | `type="password"`, `autocomplete="current-password"`. |
| Password, sign up and reset | `autocomplete="new-password"`. Hint linked with `aria-describedby`. Allow paste and password managers. |
| Show password | A real `<button type="button" aria-pressed="false|true">` with a constant name "Show password". Do not change the name when pressed. It is the last stop inside the password field's row and does not move focus away from the field. |
| Errors | Field error: text under the field, `aria-invalid="true"`, linked by `aria-describedby`. On submit with errors, move focus to the first invalid field. Form-level error: a container with `role="alert"` placed above the form (read once). The words carry the meaning, so no "Error:" prefix is needed. Icons are `aria-hidden`. |
| Status | Progress, "Password updated", "You're logged out", "Reset link sent": a `role="status"` (`aria-live="polite"`) region that exists before the text changes. |
| Order | Focus order equals visual order: heading, fields, forgot link, primary button, Google button, switch link. |
| Google button | A `<button>` whose name is its visible text. The G mark is `aria-hidden`. |
| Colour | Error and success are never colour only. Contrast: text 4.5:1, controls 3:1, also over glass. Sheets use a solid surface under form fields. |
| Motion and transparency | No sheet motion under `prefers-reduced-motion`. Solid surface under `prefers-reduced-transparency`. |
| Manual passes | VoiceOver (iPhone Safari and installed PWA), TalkBack, keyboard only, 200% zoom, largest Dynamic Type. Run with qa-engineer. |

## 8. Copy (English and es-US)

Neutral Latin American Spanish, informal "tú", plain words. The minimum password length (12, D22) is written into the strings, with no placeholder. All strings live in the message files (`src/i18n/en.json`, `es-US.json`). Button labels start with a verb. Keys are suggestions.

### Navigation and entry

| Key | English | es-US |
|---|---|---|
| `tab.account` | Account | Cuenta |
| `tab.myVenue` | My venue | Mi local |
| `auth.listBar` | List your bar | Registra tu bar |
| `auth.sheet.listBar` | Log in or create an account to list your bar. | Inicia sesión o crea una cuenta para registrar tu bar. |
| `auth.cancel` | Cancel | Cancelar |

### Titles and fields

| Key | English | es-US |
|---|---|---|
| `auth.login.title` | Log in | Iniciar sesión |
| `auth.signup.title` | Create your account | Crea tu cuenta |
| `auth.forgot.title` | Reset your password | Restablece tu contraseña |
| `auth.reset.title` | Choose a new password | Elige una contraseña nueva |
| `auth.field.email` | Email | Correo electrónico |
| `auth.field.email.example` | name@example.com | nombre@ejemplo.com |
| `auth.field.password` | Password | Contraseña |
| `auth.field.newPassword` | New password | Contraseña nueva |
| `auth.hint.passwordMin` | 12 or more characters. A passphrase works. | 12 caracteres o más. Una frase también sirve. |
| `auth.showPassword` | Show password | Mostrar contraseña |

### Buttons and links

| Key | English | es-US |
|---|---|---|
| `auth.btn.login` | Log in | Iniciar sesión |
| `auth.btn.signup` | Create account | Crear cuenta |
| `auth.btn.google` | Continue with Google | Continuar con Google |
| `auth.or` | or | o |
| `auth.link.forgot` | Forgot password? | ¿Olvidaste tu contraseña? |
| `auth.link.toSignup` | New here? Create an account | ¿Eres nuevo? Crea una cuenta |
| `auth.link.toLogin` | Already have an account? Log in | ¿Ya tienes cuenta? Inicia sesión |
| `auth.link.backToLogin` | Back to log in | Volver a iniciar sesión |
| `auth.btn.sendLink` | Send reset link | Enviar enlace |
| `auth.btn.sendAgain` | Send again | Enviar de nuevo |
| `auth.btn.sendNewLink` | Send new link | Enviar enlace nuevo |
| `auth.btn.updatePassword` | Save new password | Guardar contraseña nueva |
| `auth.btn.tryAgain` | Try again | Intentar de nuevo |
| `account.btn.logout` | Log out | Cerrar sesión |

### Forgot and reset

| Key | English | es-US |
|---|---|---|
| `auth.forgot.intro` | Enter your email and we'll send you a link to choose a new password. | Escribe tu correo y te enviaremos un enlace para elegir una contraseña nueva. |
| `auth.forgot.sent` | If an account exists for {email}, a reset link is on its way. Check your inbox and spam. | Si existe una cuenta con {email}, el enlace va en camino. Revisa tu bandeja de entrada y el correo no deseado. |
| `auth.forgot.wait` | You can send it again in {seconds} seconds. | Puedes enviarlo de nuevo en {seconds} segundos. |
| `auth.reset.done` | Password updated. You're logged in. Other devices were logged out. | Contraseña actualizada. Ya iniciaste sesión. Se cerró la sesión en tus otros dispositivos. |
| `auth.reset.expired.title` | This link has expired or was already used | Este enlace caducó o ya se usó |
| `auth.reset.expired.body` | Reset links work once and expire after a while. Enter your email to get a new one. | Los enlaces funcionan una sola vez y caducan. Escribe tu correo para recibir uno nuevo. |

### Errors

| Key | English | es-US |
|---|---|---|
| `err.email.required` | Enter your email. | Escribe tu correo. |
| `err.email.invalid` | Enter a valid email, like name@example.com. | Escribe un correo válido, como nombre@ejemplo.com. |
| `err.password.required` | Enter your password. | Escribe tu contraseña. |
| `err.password.short` | Use 12 or more characters. | Usa 12 caracteres o más. |
| `err.password.weak` | Choose a stronger password. | Elige una contraseña más segura. |
| `err.credentials` | Email or password is wrong. Try again, or reset your password. | El correo o la contraseña no son correctos. Inténtalo de nuevo o restablece tu contraseña. |
| `err.signup.failed` | We couldn't create that account. If you already have one, log in or reset your password. | No pudimos crear esa cuenta. Si ya tienes una, inicia sesión o restablece tu contraseña. |
| `err.offline` | You're offline. Signing in needs a connection. | Sin conexión. Para entrar a tu cuenta necesitas internet. |
| `err.network` | Couldn't reach WatchParty. Check your connection and try again. | No pudimos conectar con WatchParty. Revisa tu conexión e inténtalo de nuevo. |
| `err.rate` | Too many tries. Wait a minute, then try again. | Demasiados intentos. Espera un minuto e inténtalo de nuevo. |
| `err.generic` | Something went wrong. Try again. | Algo salió mal. Inténtalo de nuevo. |
| `err.google.cancelled` | Google sign-in was cancelled. | Se canceló el inicio de sesión con Google. |
| `err.google.failed` | Google sign-in didn't work. Try again, or use your email. | No pudimos entrar con Google. Inténtalo de nuevo o usa tu correo. |
| `err.session` | Your session ended. Log in to continue. | Tu sesión terminó. Inicia sesión para continuar. |

### Progress and status

| Key | English | es-US |
|---|---|---|
| `status.loggingIn` | Logging in… | Iniciando sesión… |
| `status.creating` | Creating your account… | Creando tu cuenta… |
| `status.sending` | Sending… | Enviando… |
| `status.saving` | Saving… | Guardando… |
| `status.google` | Signing you in with Google… | Entrando con Google… |
| `status.slow` | This is taking longer than usual. | Está tardando más de lo normal. |
| `status.loggedIn` | You're logged in. | Ya iniciaste sesión. |
| `status.loggedOut` | You're logged out. | Cerraste sesión. |

### Account screen

| Key | English | es-US |
|---|---|---|
| `account.title` | Account | Cuenta |
| `account.signedOut.body` | Browse matches and bars without an account. Log in to list your bar. | Mira partidos y bares sin cuenta. Inicia sesión para registrar tu bar. |
| `account.signedInAs` | Signed in as {email} | Sesión iniciada como {email} |
| `account.role.owner` | Bar owner | Dueño de bar |
| `account.role.admin` | Admin | Administrador |
| `account.createVenue.title` | Create your venue | Crea tu local |
| `account.createVenue.body` | List the matches you show and reach fans in your city. | Anuncia los partidos que pasas y llega a fans de tu ciudad. |
| `account.admin` | Admin | Administración |
| `account.signIn.title` | Ways you sign in | Cómo inicias sesión |
| `account.signIn.password` | Password | Contraseña |
| `account.signIn.google` | Google | Google |
| `account.signIn.list` | {methods} (joined with ", ") | {methods} (unidos con ", ") |
| `account.signIn.help` | Don't recognize one of these? Reset your password. | ¿No reconoces alguno? Restablece tu contraseña. |
## 9. Rules to keep

1. Never reveal whether an email has an account on **Forgot password** (same message, same timing).
2. On **Log in**, one message for a wrong password and an unknown email. On **Create account**, a neutral failure message that never says the email is taken.
3. Never block browsing because of an auth state or error.
4. Auth calls are network-only. No auth screen reads from a cache.
5. `returnTo` is a same-origin path only.
6. Never show owner or admin screens until the role is known. The server enforces access, the UI only follows.
7. No secret in client code. The browser holds the URL and the publishable key only.
8. Reset uses `token_hash`. The token is used only when the person submits the new password, then the query string is removed.
9. No Google profile picture in v1. `display_name` is always plain text.

## 10. Open questions

| For | Question |
|---|---|
| security-engineer | Leaked-password check, if the plan allows it. |
| frontend-engineer, qa-engineer | **(to verify)** Google sign-in (PKCE through `/auth/callback`) from the **installed iPhone PWA** and on Android: does the return land back in the app or in the browser, and does the PKCE verifier survive the round trip? Test on devices. |
| frontend-engineer, qa-engineer | **(to verify)** The reset link (`token_hash`) from iPhone Mail, Gmail app and desktop: it should open and work in each. Check that a scanner fetching the page does not use the token. |
| Project lead | Terms and privacy links on Create account: none exist yet. Add the line once those pages exist. |

Settled by security rulings (D22 wave 2): minimum password length 12, length only; neutral sign-up failure message; reset by `token_hash` with `signOut({ scope: 'others' })`; Google profile picture not shown; Supabase links Google to an existing account with the same email, so the "Ways you sign in" row lets people notice it.
