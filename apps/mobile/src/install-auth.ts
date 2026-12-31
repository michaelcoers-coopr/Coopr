import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Server-issued install tokens. The HMAC secret stays on the server. */

export const INSTALL_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const INSTALL_ID = /^[a-f0-9]{32}$/;

export interface GuardEnv {
  COOPR_INSTALL_SECRET?: string;
  CADDIE_DAILY_MODEL_CAP?: string;
  WEATHER_DAILY_LOOKUP_CAP?: string;
  CADDIE_MODEL_MAX_TOKENS?: string;
  CADDIE_MODEL_TIMEOUT_MS?: string;
  CADDIE_RATE_CLIENT?: string;
  CADDIE_RATE_IP?: string;
  CADDIE_RATE_GLOBAL?: string;
  WEATHER_RATE_CLIENT?: string;
  WEATHER_RATE_IP?: string;
  WEATHER_RATE_GLOBAL?: string;
  INSTALL_RATE_IP?: string;
  INSTALL_RATE_GLOBAL?: string;
  EVENT_RATE_IP?: string;
  EVENT_RATE_CLIENT?: string;
  EVENT_RATE_GLOBAL?: string;
  EVENT_CREATE_RATE_IP?: string;
  COOPR_EVENT_CREATE_TOKEN?: string;
}

export function readGuardEnv(env: Record<string, string | undefined> = process.env): GuardEnv {
  return {
    COOPR_INSTALL_SECRET: env.COOPR_INSTALL_SECRET,
    CADDIE_DAILY_MODEL_CAP: env.CADDIE_DAILY_MODEL_CAP,
    WEATHER_DAILY_LOOKUP_CAP: env.WEATHER_DAILY_LOOKUP_CAP,
    CADDIE_MODEL_MAX_TOKENS: env.CADDIE_MODEL_MAX_TOKENS,
    CADDIE_MODEL_TIMEOUT_MS: env.CADDIE_MODEL_TIMEOUT_MS,
    CADDIE_RATE_CLIENT: env.CADDIE_RATE_CLIENT,
    CADDIE_RATE_IP: env.CADDIE_RATE_IP,
    CADDIE_RATE_GLOBAL: env.CADDIE_RATE_GLOBAL,
    WEATHER_RATE_CLIENT: env.WEATHER_RATE_CLIENT,
    WEATHER_RATE_IP: env.WEATHER_RATE_IP,
    WEATHER_RATE_GLOBAL: env.WEATHER_RATE_GLOBAL,
    INSTALL_RATE_IP: env.INSTALL_RATE_IP,
    INSTALL_RATE_GLOBAL: env.INSTALL_RATE_GLOBAL,
    EVENT_RATE_IP: env.EVENT_RATE_IP,
    EVENT_RATE_CLIENT: env.EVENT_RATE_CLIENT,
    EVENT_RATE_GLOBAL: env.EVENT_RATE_GLOBAL,
    EVENT_CREATE_RATE_IP: env.EVENT_CREATE_RATE_IP,
    COOPR_EVENT_CREATE_TOKEN: env.COOPR_EVENT_CREATE_TOKEN,
  };
}

export function installSecret(env: GuardEnv): string | null {
  const secret = env.COOPR_INSTALL_SECRET?.trim() ?? '';
  if (!secret || /\s/.test(secret)) return null;
  return secret;
}

export function newInstallId(): string {
  return randomBytes(16).toString('hex');
}

export function validInstallId(value: string): boolean {
  return INSTALL_ID.test(value);
}

function mac(secret: string, installId: string, issuedAt: number): string {
  return createHmac('sha256', secret).update(`v1.${installId}.${issuedAt}`).digest('base64url');
}

export function issueInstallToken(secret: string, installId: string, now: number): string {
  return `v1.${installId}.${now}.${mac(secret, installId, now)}`;
}

export function readInstallClaims(header: string | null, env: GuardEnv, now: number, allowExpired = false): { installId: string; issuedAt: number; expired: boolean } | null {
  const secret = installSecret(env);
  if (!secret || !header) return null;
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  const installId = parts[1] ?? '';
  const issuedAt = Number(parts[2]);
  const supplied = parts[3] ?? '';
  if (!validInstallId(installId) || !Number.isSafeInteger(issuedAt)) return null;
  if (issuedAt > now + 60_000) return null;
  const expired = now - issuedAt > INSTALL_TOKEN_TTL_MS;
  if (expired && !allowExpired) return null;
  const expected = Buffer.from(mac(secret, installId, issuedAt));
  const got = Buffer.from(supplied);
  if (expected.length !== got.length) return null;
  return timingSafeEqual(expected, got) ? { installId, issuedAt, expired } : null;
}

export function readInstallToken(header: string | null, env: GuardEnv, now: number): string | null {
  return readInstallClaims(header, env, now)?.installId ?? null;
}

export function installTokenState(header: string | null, env: GuardEnv, now: number): 'missing' | 'valid' | 'expired' | 'invalid' {
  if (!header) return 'missing';
  const live = readInstallClaims(header, env, now);
  if (live) return 'valid';
  const stale = readInstallClaims(header, env, now, true);
  if (stale?.expired) return 'expired';
  return 'invalid';
}

export function bearerMatches(header: string | null, expected: string | undefined): boolean {
  const secret = expected?.trim() ?? '';
  if (!secret || /\s/.test(secret) || !header) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

export function envInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw == null || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) return fallback;
  return value;
}
