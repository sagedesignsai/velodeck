#!/usr/bin/env node
// Runs the TypeScript agent harness through the workspace's existing tsx
// installation so the web package does not need a direct devDependency.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const drizzleKitEntry = require.resolve('drizzle-kit');
const requireFromDrizzleKit = createRequire(drizzleKitEntry);
const tsxPackage = requireFromDrizzleKit.resolve('tsx/package.json');
const tsxCli = join(dirname(tsxPackage), 'dist', 'cli.mjs');
const scriptPath = join(
  dirname(fileURLToPath(import.meta.url)),
  'agent-harness.ts',
);

const result = spawnSync(
  process.execPath,
  [tsxCli, scriptPath, ...process.argv.slice(2)],
  { stdio: 'inherit' },
);

if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);
