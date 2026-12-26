import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import argon2 from 'argon2';
import bcrypt from 'bcryptjs';
import { AppError } from '../utils/errors';

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
} as const;

export const AUTH_CONSTANT_FLOOR_MS = 300;

const MAX_CONCURRENT_ARGON2 = Math.max(1, Number(process.env.MAX_CONCURRENT_ARGON2 || 8));
const MAX_ARGON2_QUEUE = Math.max(10, Number(process.env.MAX_ARGON2_QUEUE || 200));

let activeArgon2 = 0;
const argon2Queue: Array<() => void> = [];

/**
 * Limits concurrent Argon2id operations (64 MB RAM each) so traffic spikes
 * queue safely instead of triggering an out-of-memory crash.
 */
async function withArgon2Slot<T>(work: () => Promise<T>): Promise<T> {
  if (activeArgon2 >= MAX_CONCURRENT_ARGON2) {
    if (argon2Queue.length >= MAX_ARGON2_QUEUE) {
      throw new AppError(
        'Authentication service is busy. Please try again in a few seconds.',
        503,
        'AUTH_BUSY',
      );
    }
    await new Promise<void>((resolve) => {
      argon2Queue.push(resolve);
    });
  }
  activeArgon2 += 1;
  try {
    return await work();
  } finally {
    activeArgon2 -= 1;
    const next = argon2Queue.shift();
    if (next) next();
  }
}

export function getAuthQueueStats() {
  return {
    active: activeArgon2,
    queued: argon2Queue.length,
    maxConcurrent: MAX_CONCURRENT_ARGON2,
    maxQueue: MAX_ARGON2_QUEUE,
  };
}

let dummyHashPromise: Promise<string> | null = null;

function getDummyPasswordHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword(randomBytes(32).toString('hex')).catch((error) => {
      dummyHashPromise = null;
      throw error;
    });
  }
  return dummyHashPromise;
}

export const hashPassword = (password: string) =>
  withArgon2Slot(() => argon2.hash(password, ARGON2_OPTIONS));

export function isPasswordHash(value: unknown): value is string {
  return typeof value === 'string' && (value.startsWith('$argon2') || /^\$2[aby]\$\d{2}\$/.test(value));
}

// bcrypt is accepted only to migrate existing accounts on successful login.
export const verifyPassword = (password: string, encoded: string) =>
  encoded.startsWith('$argon2')
    ? withArgon2Slot(() => argon2.verify(encoded, password))
    : bcrypt.compare(password, encoded);

/**
 * Verifies a password while performing full Argon2id work even when no valid
 * hash is present, preventing user-existence timing leaks.
 */
export async function verifyPasswordConstantTime(
  password: string,
  encoded: string | null | undefined,
): Promise<boolean> {
  if (!isPasswordHash(encoded)) {
    const dummyHash = await getDummyPasswordHash();
    await verifyPassword(password, dummyHash).catch(() => false);
    return false;
  }
  try {
    return await verifyPassword(password, encoded);
  } catch {
    return false;
  }
}

/**
 * Compares arbitrary-length strings in fixed time by hashing both values first.
 */
export function timingSafeTextEqual(left: string, right: string): boolean {
  const digestLeft = createHash('sha256').update(left, 'utf8').digest();
  const digestRight = createHash('sha256').update(right, 'utf8').digest();
  return timingSafeEqual(digestLeft, digestRight);
}

/**
 * Pads elapsed execution time to a minimum floor so database/cache or mail-dispatch
 * timing differences cannot reveal account existence.
 */
export async function ensureMinimumDuration(
  startedAtMs: number,
  minDurationMs: number = AUTH_CONSTANT_FLOOR_MS,
): Promise<void> {
  const remaining = Math.ceil(minDurationMs - (performance.now() - startedAtMs));
  if (remaining > 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, remaining));
  }
}
