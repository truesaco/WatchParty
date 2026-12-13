// Writes dist/_headers after `vite build` (doc 05 §5, D22 F5). Fails closed.
// The CSP names exactly one Supabase host, taken from VITE_SUPABASE_URL:
//   https://<ref>.supabase.co                       anywhere
//   http://127.0.0.1:54321                          only on a local build (not on Netlify)
// Every other value (wildcards, other hosts, paths, ports, credentials, missing) exits 1, so no deploy.
// All response headers live in this one generated file (ADR 0002); netlify.toml carries none.
import { writeFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LOCAL_SUPABASE = 'http://127.0.0.1:54321';

/** Returns the one allowed Supabase origin, or throws. */
export function supabaseOrigin(raw, { onNetlify }) {
  if (!raw || typeof raw !== 'string') throw new Error('VITE_SUPABASE_URL is not set');
  let u;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new Error('VITE_SUPABASE_URL is not a URL (value not echoed)');
  }
  const clean = !u.username && !u.password && (u.pathname === '/' || u.pathname === '') && !u.search && !u.hash;
  if (clean && u.protocol === 'https:' && !u.port && /^[a-z0-9]+\.supabase\.co$/.test(u.hostname)) return u.origin;
  if (clean && u.origin === LOCAL_SUPABASE) {
    if (onNetlify) throw new Error('VITE_SUPABASE_URL points at the local stack, which is not allowed on Netlify');
    return u.origin;
  }
  // Never echo the raw value into the build log: a mis-pasted key would leak there.
  throw new Error(`VITE_SUPABASE_URL must be https://<project-ref>.supabase.co (or ${LOCAL_SUPABASE} locally); value not echoed`);
}

/** The CSP line from doc 05 §5 (source of truth), for one Supabase host. */
export function csp(host) {
  return [
    "default-src 'self'",
    `img-src 'self' https://r2.thesportsdb.com ${host} data:`,
    `connect-src 'self' ${host}`,
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
  ].join('; ');
}

export function headersFile(host) {
  return `/*
  Content-Security-Policy: ${csp(host)}
  Referrer-Policy: strict-origin-when-cross-origin
  X-Content-Type-Options: nosniff
  Permissions-Policy: geolocation=(self), camera=(), microphone=()

/auth/*
  Cache-Control: no-store
  Referrer-Policy: no-referrer

/sw.js
  Cache-Control: no-cache

/manifest.webmanifest
  Content-Type: application/manifest+json

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  try {
    const onNetlify = process.env.NETLIFY === 'true';
    // Same source as the bundle: process.env first, then .env files (Vite's own loader, VITE_ only).
    const { loadEnv } = await import('vite');
    const env = loadEnv('production', root, 'VITE_');
    const host = supabaseOrigin(process.env.VITE_SUPABASE_URL ?? env.VITE_SUPABASE_URL, { onNetlify });
    const dist = join(root, 'dist');
    if (!existsSync(dist)) throw new Error('dist/ not found: run vite build first');
    writeFileSync(join(dist, '_headers'), headersFile(host));
    console.log(`write-csp: dist/_headers written for ${host}`);
  } catch (e) {
    console.error(`write-csp: FAILED: ${e.message}`);
    process.exit(1);
  }
}
