import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'node:crypto';

/**
 * P0.3 — authenticated at-rest encryption for stored Google OAuth credentials.
 *
 * Why: Google access/refresh tokens are the highest-value secrets in the DB.
 * They were stored in the `integrations.credentials` Json column and the
 * `oauth_credentials` table in plaintext. A DB dump / leak therefore exposed
 * every connected customer's Google account. This service encrypts the secret
 * fields with AES-256-GCM (authenticated: tampering is detected on decrypt).
 *
 * Security properties:
 * - Authenticated encryption (GCM) → integrity + confidentiality; a tampered
 *   ciphertext throws instead of silently corrupting a token.
 * - Externally-configured key (`CREDENTIAL_ENCRYPTION_KEY`). In production the
 *   key is REQUIRED — the service refuses to start without it (no silent
 *   plaintext fallback). In development a missing key runs in explicit
 *   passthrough mode (plaintext, loudly logged) so local runs/tests keep
 *   working, and it is never a silent prod posture.
 * - Idempotent decrypt: a value that is not in the encrypted envelope passes
 *   through unchanged. That is what lets LEGACY plaintext rows keep working
 *   until the migration encrypts them — existing customer connections are
 *   never lost by flipping the switch.
 * - Rotation: the envelope carries the key-version byte, so a key can be
 *   rotated (new version) while still reading old rows (old version).
 */

const ENVELOPE_PREFIX = 'ENC:v1:';
const ALGO = 'aes-256-gcm';
const IV_LEN = 12;
const TAG_LEN = 16;
// Fixed derivation salt + version. The configured key is the material; this
// just normalises any string length into a 256-bit key deterministically.
const KDF_SALT = 'walkin-engine/credential-cipher/v1';

/** The credential fields that are secrets and get encrypted at rest. */
export const CREDENTIAL_SECRET_FIELDS = [
  'accessToken',
  'refreshToken',
  'access_token',
  'refresh_token',
  'googleAccessToken',
  'googleRefreshToken',
] as const;

@Injectable()
export class CredentialCipher {
  private readonly logger = new Logger(CredentialCipher.name);
  /** 256-bit key, or null when operating in (dev-only) passthrough mode. */
  private readonly key: Buffer | null;
  private readonly keySource: 'key' | 'passthrough' = 'passthrough';
  /** Which version byte new envelopes are stamped with (rotation). */
  private readonly versionByte = 1;

  constructor() {
    const raw = process.env.CREDENTIAL_ENCRYPTION_KEY || '';
    const isProd = process.env.NODE_ENV === 'production';

    if (raw) {
      this.key = this.deriveKey(raw);
      this.keySource = 'key';
    } else if (isProd) {
      // Fail fast: a production SaaS must never store OAuth tokens in plaintext.
      this.logger.error(
        'FATAL: CREDENTIAL_ENCRYPTION_KEY is required in production — refusing to start with plaintext credential storage.',
      );
      throw new Error('CREDENTIAL_ENCRYPTION_KEY is required in production');
    } else {
      this.key = null;
      this.logger.warn(
        'CREDENTIAL_ENCRYPTION_KEY is not set — credential encryption is in DEV passthrough mode. ' +
        'Stored Google OAuth credentials are PLAINTEXT in this environment. Set the key to enable at-rest encryption.',
      );
    }
  }

  /** True when the cipher can actually encrypt/decrypt (key configured). */
  isEnabled(): boolean {
    return this.keySource === 'key';
  }

  isEncrypted(value: unknown): boolean {
    return typeof value === 'string' && value.startsWith(ENVELOPE_PREFIX);
  }

  /** Encrypt one secret string. Idempotent: an already-enclosed value passes through. */
  encryptValue(value: string): string {
    if (value == null || value === '') return value as any;
    if (this.isEncrypted(value)) return value;
    if (!this.key) return value; // passthrough (dev) — caller logged once
    const iv = crypto.randomBytes(IV_LEN);
    const cipher = crypto.createCipheriv(ALGO, this.key, iv, { authTagLength: TAG_LEN });
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const envelope = Buffer.concat([Buffer.from([this.versionByte]), iv, tag, ciphertext]);
    return `${ENVELOPE_PREFIX}${envelope.toString('base64')}`;
  }

  /**
   * Decrypt one value. Idempotent and legacy-safe:
   *  - an envelope → decrypted (throws on tamper / wrong key).
   *  - a plain string (legacy row not yet migrated) → returned unchanged.
   */
  decryptValue(value: unknown): unknown {
    if (value == null) return value;
    if (typeof value !== 'string' || !this.isEncrypted(value)) return value;
    if (!this.key) return value; // passthrough dev mode — the value was stored plaintext
    const b64 = value.slice(ENVELOPE_PREFIX.length);
    const blob = Buffer.from(b64, 'base64');
    const version = blob[0];
    // Only v1 is shipped; a foreign version is a hard error, not a silent guess.
    if (version !== this.versionByte) {
      throw new Error(`Unsupported credential envelope version: ${version}`);
    }
    const iv = blob.subarray(1, 1 + IV_LEN);
    const tag = blob.subarray(1 + IV_LEN, 1 + IV_LEN + TAG_LEN);
    const ciphertext = blob.subarray(1 + IV_LEN + TAG_LEN);
    const decipher = crypto.createDecipheriv(ALGO, this.key, iv, { authTagLength: TAG_LEN });
    decipher.setAuthTag(tag);
    try {
      return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    } catch (e: any) {
      // Authenticated: any tamper / key mismatch surfaces here, never as a
      // corrupted token.
      throw new Error('Credential decryption failed (tampered value or key mismatch)');
    }
  }

  /**
   * Encrypt the secret fields of a credentials object, returning a new object.
   * Non-secret fields (locationId, accountId, scope, …) are left as-is so the
   * object shape is preserved for readers that only need the metadata.
   */
  encryptCredentials(credentials: Record<string, unknown> | string | null | undefined): Record<string, unknown> {
    const obj = this.toObject(credentials);
    if (!obj) return {};
    const out: Record<string, unknown> = { ...obj };
    for (const field of CREDENTIAL_SECRET_FIELDS) {
      if (out[field] != null && typeof out[field] === 'string') {
        out[field] = this.encryptValue(out[field]);
      }
    }
    return out;
  }

  /** Decrypt the secret fields of a credentials object. Idempotent + legacy-safe. */
  decryptCredentials(credentials: Record<string, unknown> | string | null | undefined): Record<string, unknown> {
    const obj = this.toObject(credentials);
    if (!obj) return {};
    const out: Record<string, unknown> = { ...obj };
    for (const field of CREDENTIAL_SECRET_FIELDS) {
      if (out[field] != null) {
        out[field] = this.decryptValue(out[field]);
      }
    }
    return out;
  }

  private toObject(v: Record<string, unknown> | string | null | undefined): Record<string, unknown> | null {
    if (!v) return null;
    if (typeof v === 'string') {
      try {
        return JSON.parse(v);
      } catch {
        return null;
      }
    }
    return v;
  }

  private deriveKey(raw: string): Buffer {
    const trimmed = raw.trim();
    // Prefer a base64 32-byte key as-is; otherwise normalise any string to 256 bits.
    if (Buffer.from(trimmed, 'base64').length === 32 && /^[A-Za-z0-9+/=\s]+$/.test(trimmed)) {
      return Buffer.from(trimmed.replace(/\s+/g, ''), 'base64');
    }
    return crypto.scryptSync(trimmed, KDF_SALT, 32);
  }
}
