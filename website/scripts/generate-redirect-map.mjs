#!/usr/bin/env node
// Usage: node scripts/generate-redirect-map.mjs > redirect-map.txt
//
// Prints one line per redirect in src/redirects.mjs: the S3 key of the page
// Astro builds for it and the target. The deploy sets each target as that
// object's website redirect, so the S3 website endpoint answers with a 301
// instead of serving the meta refresh page.
import {existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {redirects} from '../src/redirects.mjs';

const distDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'dist',
);

for (const [from, to] of Object.entries(redirects)) {
  const key = path.posix.relative(
    '/',
    path.posix.join('/', from, 'index.html'),
  );
  if (!existsSync(path.join(distDir, key))) {
    throw new Error(`The redirect ${from} has no built page at dist/${key}.`);
  }
  console.log(`${key} ${to}`);
}
