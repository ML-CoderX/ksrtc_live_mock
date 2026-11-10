import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
export function validatePin(pin) {
  if (!/^\d{4,8}$/.test(pin || ''))
    throw new Error('DEMO_DRIVER_PIN must contain 4–8 digits.');
}
export async function hashPin(pin) {
  validatePin(pin);
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(pin, salt, 32);
  return `scrypt$${salt}$${key.toString('hex')}`;
}
export async function verifyPin(pin, encoded) {
  if (typeof pin !== 'string' || typeof encoded !== 'string') return false;
  const [algorithm, salt, expected, extra] = encoded.split('$');
  if (
    algorithm !== 'scrypt' ||
    !/^[a-f0-9]{32}$/.test(salt) ||
    !/^[a-f0-9]{64}$/.test(expected) ||
    extra !== undefined
  )
    return false;
  const actual = await scrypt(pin, salt, 32);
  return timingSafeEqual(actual, Buffer.from(expected, 'hex'));
}
