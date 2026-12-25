import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';

/** scrypt's cost: slow enough to make guessing passwords from a stolen database very expensive. */
const KEY_LENGTH = 64;
const SALT_BYTES = 16;

const derive = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) =>
    scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );

/**
 * A password is never stored: only "scrypt$salt$hash". The salt is random for every account, so two players with
 * the same password do not get the same hash.
 */
export const hashPassword = async (password: string): Promise<string> => {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(password, salt);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
};

/** Compares in constant time, so the answer time tells nothing about the password. */
export const verifyPassword = async (password: string, stored: string): Promise<boolean> => {
  const [scheme, saltHex, keyHex] = stored.split('$');
  if (scheme !== 'scrypt' || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const key = await derive(password, Buffer.from(saltHex, 'hex'));
  return key.length === expected.length && timingSafeEqual(key, expected);
};

/** A new session token: 32 random bytes, given once to the player's browser. */
export const newToken = (): string => randomBytes(32).toString('base64url');

/** Tokens are stored hashed: a leaked database does not let anybody sign in. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');
