#!/usr/bin/env node
// Compares the live source-discovery Worker's /health manifestVersion with
// SOURCE_MANIFEST_VERSION in the checked-out commit. Exits 1 on a mismatch so
// merged-but-undeployed Worker code is reported (issue #1008).
//
// Usage: node .github/scripts/check-source-discovery-manifest.mjs [--attempts N]
// /health returns 503 while ingestion is degraded; the body still carries
// manifestVersion, so the status code is not treated as a failure here.

import process from 'node:process';
import { SOURCE_MANIFEST_VERSION } from '../../workers/source-discovery/src/source-manifest.js';

export const HEALTH_URL = 'https://rosen-source-discovery.jamditis.workers.dev/health';
const RETRY_DELAY_MS = 10_000;

async function readLiveVersion() {
  try {
    const response = await fetch(HEALTH_URL, {
      headers: { 'cache-control': 'no-cache' },
      signal: AbortSignal.timeout(20_000),
    });
    const body = await response.json();
    return { status: response.status, version: body.manifestVersion ?? null };
  } catch (error) {
    return { status: 0, version: null, error: error.message };
  }
}

async function main() {
  const attemptsFlag = process.argv.indexOf('--attempts');
  const attempts = attemptsFlag === -1 ? 1 : Number(process.argv[attemptsFlag + 1]);
  let live;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    live = await readLiveVersion();
    if (live.version === SOURCE_MANIFEST_VERSION) break;
    if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  }
  const detail = `expected=${SOURCE_MANIFEST_VERSION} live=${live.version ?? 'unreadable'} http=${live.status}`;
  if (live.version !== SOURCE_MANIFEST_VERSION) {
    console.error(`Source-discovery Worker drift: ${detail}${live.error ? ` error=${live.error}` : ''}`);
    process.exit(1);
  }
  console.log(`Source-discovery Worker matches: ${detail}`);
}

await main();
