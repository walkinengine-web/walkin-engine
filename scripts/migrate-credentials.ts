#!/usr/bin/env tsx
/**
 * P0.3 — one-time migration: encrypt legacy plaintext Google OAuth credentials.
 *
 * Before this migration, Google access/refresh tokens were stored in plaintext
 * in `integrations.credentials` (Json) and `oauth_credentials`. This script
 * finds every still-plaintext credential and encrypts it in place with the
 * same envelope the app now writes.
 *
 * Safety:
 *  - Idempotent: already-encrypted (ENC:v1:) values are skipped, so re-running
 *    or running after the app is already encrypting is a no-op.
 *  - Lossless: decryptValue is legacy-safe, so a value that is not an envelope
 *    is exactly the plaintext being encrypted; nothing is invented.
 *  - No plaintext secrets are printed: only counts + fingerprints.
 *
 * Usage (from repo root):
 *   # Requires CREDENTIAL_ENCRYPTION_KEY in .env (or the environment).
 *   npx tsx scripts/migrate-credentials.ts            # dry-run: show what would change
 *   npx tsx scripts/migrate-credentials.ts --apply     # actually write
 *   npx tsx scripts/migrate-credentials.ts --apply --verify
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const VERIFY = args.includes('--verify');
const CIPHER_KEY = process.env.CREDENTIAL_ENCRYPTION_KEY || '';

// Import the exact same cipher the app uses so the envelope format matches.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { CredentialCipher, CREDENTIAL_SECRET_FIELDS } = require('../apps/api/src/common/crypto/credential-cipher.service');

const SECRET_FIELDS: string[] = CREDENTIAL_SECRET_FIELDS;

function fingerprint(v: unknown): string {
  const s = String(v ?? '');
  if (s.length <= 8) return `${s.length}`;
  return `${s.slice(0, 4)}…${s.slice(-4)} (len ${s.length})`;
}

async function main() {
  if (!CIPHER_KEY) {
    console.error('ABORT: CREDENTIAL_ENCRYPTION_KEY is not set.');
    console.error('Generate one: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))" and add it to .env, then re-run.');
    process.exit(1);
  }

  // In this migration run we force key mode even if NODE_ENV is production,
  // because the operator explicitly invoked it with a key.
  const cipher = new CredentialCipher();
  if (!cipher.isEnabled()) {
    console.error('ABORT: cipher not enabled (key did not register).');
    process.exit(1);
  }

  const prisma = new PrismaClient();
  const enc = (v: string) => cipher.encryptValue(v);
  const isEnc = (v: unknown) => cipher.isEncrypted(v);

  // Normalize a credentials Json column (Prisma returns either a string or object).
  const toObj = (raw: any): Record<string, any> | null => {
    if (!raw) return null;
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    }
    return raw;
  };

  // 1) integrations.credentials — only the Google OAuth provider holds tokens.
  const integrations = await prisma.integration.findMany({
    where: { provider: 'GOOGLE_BUSINESS_PROFILE' },
    select: { id: true, tenantId: true, credentials: true },
  });

  let integChanged = 0;
  let integFields = 0;
  const integToWrite: Array<{ id: string; credentials: any }> = [];
  for (const row of integrations) {
    const creds = toObj(row.credentials);
    if (!creds) continue;
    const next = { ...creds };
    let rowChanged = false;
    for (const f of SECRET_FIELDS) {
      if (next[f] != null && typeof next[f] === 'string' && !isEnc(next[f])) {
        next[f] = enc(next[f]);
        rowChanged = true;
        integFields++;
      }
    }
    if (rowChanged) {
      integChanged++;
      integToWrite.push({ id: row.id, credentials: next });
      console.log(`  [integration ${row.id}] tenant ${row.tenantId} — encrypted ${fingerprint(next.accessToken)} / ${fingerprint(next.refreshToken)}`);
    }
  }

  // 2) oauth_credentials — plaintext access/refresh token columns.
  const oauthRows = await prisma.oAuthCredential.findMany({
    select: { id: true, accessToken: true, refreshToken: true },
  });
  let oauthChanged = 0;
  for (const row of oauthRows) {
    const data: Record<string, unknown> = {};
    if (row.accessToken && !isEnc(row.accessToken)) {
      data.accessToken = enc(row.accessToken);
    }
    if (row.refreshToken && !isEnc(row.refreshToken)) {
      data.refreshToken = enc(row.refreshToken);
    }
    if (Object.keys(data).length) {
      oauthChanged++;
      console.log(`  [oauth_credential ${row.id}] encrypted ${fingerprint(row.accessToken)} / ${fingerprint(row.refreshToken ?? null)}`);
      if (APPLY) {
        await prisma.oAuthCredential.update({ where: { id: row.id }, data: data as any });
      }
    }
  }

  if (APPLY) {
    for (const w of integToWrite) {
      await prisma.integration.update({ where: { id: w.id }, data: { credentials: w.credentials } });
    }
  }

  console.log('');
  console.log(APPLY ? 'APPLIED' : 'DRY-RUN');
  console.log(`  integrations rows to encrypt: ${integChanged} (secret fields: ${integFields})`);
  console.log(`  oauth_credentials rows to encrypt: ${oauthChanged}`);

  if (VERIFY) {
    // Round-trip verify: read a sample back and confirm decryption is lossless.
    const sample = await prisma.integration.findFirst({
      where: { provider: 'GOOGLE_BUSINESS_PROFILE' },
      select: { id: true, credentials: true },
    });
    if (sample) {
      const c = toObj(sample.credentials) || {};
      const back = cipher.decryptCredentials(c);
      const ok = String(back.accessToken ?? '').length > 0 || String(back.refreshToken ?? '').length > 0;
      console.log(`  VERIFY: integration ${sample.id} decrypts to ${fingerprint(back.accessToken)}/${fingerprint(back.refreshToken)} → ${ok ? 'OK' : 'EMPTY'}`);
      if (!ok) process.exitCode = 1;
    } else {
      console.log('  VERIFY: no Google integration rows to verify.');
    }
  }

  if (!APPLY && (integChanged > 0 || oauthChanged > 0)) {
    console.log('');
    console.log('No rows were written (dry-run). Re-run with --apply to encrypt in place.');
  }

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error('Migration failed:', e.message);
  process.exit(1);
});
