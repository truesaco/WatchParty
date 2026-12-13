// WatchParty Vitest config. D23 item 4: import nothing from src/, and run only tests/**.
// Unit and function tests run in node; tests/ui/** runs in jsdom.
import { defineConfig } from 'vitest/config';

const include = ['tests/**/*.test.ts?(x)'];

export default defineConfig({
  esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'node', include, exclude: ['tests/ui/**', 'tests/e2e/**'], environment: 'node' },
      },
      {
        extends: true,
        test: { name: 'ui', include: ['tests/ui/**/*.test.ts?(x)'], environment: 'jsdom' },
      },
    ],
  },
});
