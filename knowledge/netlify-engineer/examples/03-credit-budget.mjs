// Example 3: monthly credit estimate for the Free plan (300, hard limit) using Netlify's published rates.
// Run: node knowledge/netlify-engineer/examples/03-credit-budget.mjs
import assert from 'node:assert/strict';

const RATES = { deploy: 15, per10kRequests: 2, perGB: 20, perGBHour: 10 };   // docs: how-credits-work (2026-12-12)

export function estimate({ deploys, requests, bandwidthGB, functions }) {
  const gbHours = functions.reduce((s, f) => s + (f.memoryMB / 1024) * (f.avgSeconds * f.invocations) / 3600, 0);
  const parts = {
    deploys: deploys * RATES.deploy,
    requests: (requests / 10_000) * RATES.per10kRequests,
    bandwidth: bandwidthGB * RATES.perGB,
    compute: gbHours * RATES.perGBHour,
  };
  const total = Object.values(parts).reduce((a, b) => a + b, 0);
  return { parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, +v.toFixed(1)])), total: +total.toFixed(1), gbHours: +gbHours.toFixed(2) };
}

const base = { deploys: 10, requests: 150_000, bandwidthGB: 1 };      // D3: 10 deploys; ~150k requests incl. assets
const refresh = { name: 'refresh-matches-background', memoryMB: 1024, avgSeconds: 70, invocations: 4 * 31 }; // every 6 h, paced calls
const jobs = { name: 'agent-job-background', memoryMB: 1024, avgSeconds: 300, invocations: 25 };              // ~25 jobs x 5 min

// Naive: every page view calls a function (/api/matches, /api/venues) with no CDN cache.
const naive = estimate({ ...base, functions: [refresh, jobs, { name: 'api uncached', memoryMB: 1024, avgSeconds: 0.4, invocations: 60_000 }] });
// Good: the browser reads matches/venues from Supabase directly (RLS), /api/matches is CDN-cached with
// Netlify-CDN-Cache-Control: durable, so only cache misses and admin calls invoke functions.
const good = estimate({ ...base, functions: [refresh, jobs, { name: 'api cached + admin', memoryMB: 1024, avgSeconds: 0.4, invocations: 3_000 }] });
console.log('naive:', naive);
console.log('good: ', good);
assert.ok(naive.total > 300, 'uncached API traffic alone would exhaust the Free plan');
assert.ok(good.total < 300, 'cached design fits the Free plan');
console.log(`good design uses ${Math.round(good.total / 3)}% of 300 credits (D3 plans ~260); the 80% alert line is 240, so use fewer than 10 deploys in a busy month`);
// Every extra production deploy costs 15; a rollback costs 0; a failed deploy costs 0.
assert.equal(estimate({ deploys: 20, requests: 0, bandwidthGB: 0, functions: [] }).parts.deploys, 300); // 20 deploys alone = 300
console.log('OK: compute, not only deploys, decides the Free-plan budget: cache at the CDN and keep reads off functions');
