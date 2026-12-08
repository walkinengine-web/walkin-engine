// Shared Postgres client helper for tooling scripts (P0 secret hygiene).
// Scripts must never hardcode DB credentials; the connection comes from
// DATABASE_URL (first match wins):
//   1. process.env.DATABASE_URL
//   2. DATABASE_URL parsed from the repo-root .env file (local dev config)
// Fails fast with a helpful message if neither is present. Never falls back
// to a real or weak hardcoded password.
'use strict';

const fs = require('fs');
const path = require('path');
const pg = require('pg');

function readDotEnvVar(name) {
  try {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', '.env'), 'utf8');
    const line = src.split(/\r?\n/).find((l) => l.startsWith(`${name}=`));
    if (!line) return '';
    let v = line.slice(name.length + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    return v;
  } catch {
    return '';
  }
}

function resolveDatabaseUrl() {
  const url = process.env.DATABASE_URL || readDotEnvVar('DATABASE_URL');
  if (!url) {
    console.error(
      [
        'FATAL: no DATABASE_URL available for this tool script.',
        '  Set it for the run (PowerShell):  $env:DATABASE_URL="postgresql://user:pass@host:5432/db"; node <script>',
        '  or add DATABASE_URL to the repo-root .env file (template: .env.example).',
        '  Hardcoded DB credentials in scripts are banned by P0 secret hygiene.',
      ].join('\n'),
    );
    process.exit(2);
  }
  return url;
}

// node-postgres accepts a connection string directly as the Client argument.
function clientFromEnv() {
  return new pg.Client(resolveDatabaseUrl());
}

module.exports = { pg, resolveDatabaseUrl, clientFromEnv };
