/// <reference types="vite/client" />

// The browser gets exactly two build-time values (doc 05 §4, D22).
// scripts/check-architecture.mjs fails the build if src/ reads any other import.meta.env variable.
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
