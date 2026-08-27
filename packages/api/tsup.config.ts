import { defineConfig } from 'tsup';

export default defineConfig([
  // Framework-agnostic entry — no "use client" directive
  {
    entry: ['src/index.ts'],
    format: ['esm'],
    dts: true,
    sourcemap: true,
    clean: true,
    treeshake: true,
    target: 'es2022',
    platform: 'neutral',
    external: ['react', 'react/jsx-runtime', '@nextpilot/core'],
    minify: true,
    minifyIdentifiers: true,
  },
  // React entry — "use client" is injected via post-build script
  {
    entry: ['src/react.tsx'],
    format: ['esm'],
    dts: true,
    sourcemap: true,
    clean: false,
    treeshake: true,
    target: 'es2022',
    platform: 'neutral',
    external: ['react', 'react/jsx-runtime', '@nextpilot/core'],
    loader: { '.tsx': 'tsx' },
    minify: true,
    minifyIdentifiers: true,
  },
]);
