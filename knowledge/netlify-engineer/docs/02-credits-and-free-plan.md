# How credits work (Free plan)

Source: https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/ (served at https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work/)
Retrieved: 2026-12-12

## Allotment

| Free | Personal | Pro |
|---|---|---|
| 300 credits/month | 1,000 credits/month | starts at 3,000 credits/month |
| **Hard limit** | can buy more | can buy more |

"Once your credit balance is completely used up, all of your web projects (sites/apps) are paused and visitors to your web projects will find a `Site not available` page at each of your web project's URLs." Monthly plan credits reset each cycle and do not roll over (Free). Auto recharge is "N/A" on Free.

## What costs credits

| Feature | Credits |
|---|---|
| Production deploys | **15 each** |
| Deploy Previews or branch deploys | **0** |
| Compute (functions incl. scheduled and background) | **10 per GB-hour** ("A GB-hour represents a combination of memory allocation and execution time") |
| AI inference (Netlify AI Gateway) | 180 per USD |
| Netlify Forms submissions | free |
| Bandwidth | **20 per GB** |
| Web requests | **2 per 10,000 requests** (HTML, images, JS, CSS, functions — production URL and active previews) |

- "each successful production deploy consumes 15 credits".
- "**Failed deploys and rolling back a production deploy to a previous production deploy does not consume credits.**"
- Edge functions don't count toward compute; they are counted as web requests.

## WatchParty budget (D3, docs/decisions.md)

10 production deploys = 150; match refresh ≈ 40; agent jobs ≈ 20; requests ≈ 30; bandwidth ≈ 20 → ≈ 260 of 300. Rollbacks are free, so "roll back first, fix later" is the cheapest incident response. The `[build] ignore` rule keeps docs-only commits from becoming production deploys.
