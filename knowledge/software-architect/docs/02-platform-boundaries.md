# Platform boundaries: Supabase services and Netlify function limits

Sources:
- Supabase, "Architecture", https://supabase.com/docs/guides/getting-started/architecture (source: supabase/supabase apps/docs/content/guides/getting-started/architecture.mdx)
- Netlify, "Scheduled Functions", https://docs.netlify.com/build/functions/scheduled-functions/
- Netlify, "Credit-based pricing plans", https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/ (see knowledge/netlify-engineer/docs/02 for the full notes)
Retrieved: 2026-12-12

## What the sources say
- Supabase has an API gateway (Envoy) in front of services that all talk to **one Postgres**:
  - GoTrue (Auth): "A JWT-based API … integrates with Postgres's Row Level Security";
  - PostgREST: "turns your Postgres database directly into a RESTful API";
  - Realtime;
  - Storage;
  - postgres-meta;
  - Edge Functions;
  - pg_graphql.
- Supabase product principle: "Can a user run this product with nothing but a Postgres database?"
- Netlify scheduled functions:
  - use UTC cron;
  - have a 30 s execution limit;
  - run only on published deploys;
  - can't be invoked by URL.
- Free plan: 300 credits per month, a hard limit, and sites pause when it runs out. A production deploy costs 15 credits, compute 10 per GB-hour, bandwidth 20 per GB, and web requests 2 per 10k.

## Architecture consequences for WatchParty (no other servers, D1)
- **Authorization lives in Postgres RLS**, because PostgREST exposes tables directly. A missing policy is a data leak, not a missing feature.
- **The browser reads public data straight from Supabase** (anon key + RLS) or from CDN-cached function responses. Routing every read through a function burns compute credits (see netlify-engineer example 03: the naive design comes to 311.6 credits).
- **Functions exist only for secrets or third parties**: TheSportsDB refresh (scheduled, 30 s, so paced work goes to a background function), the Claude API, the GitHub commit (agent-approve) and admin actions.
- Edge Functions on Supabase are not used. That would be a second function platform (D1).
