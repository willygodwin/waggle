// Password hashing (scrypt — built into Node, no native deps) + bearer-token auth.
import crypto from 'node:crypto';
import { db, save, id } from './db.js';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(password, salt, 64).toString('hex');
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(test, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function createToken(userId) {
  const token = crypto.randomBytes(24).toString('hex');
  db.tokens[token] = userId;
  save();
  return token;
}

export function authMiddleware(req, res, next) {
  const header = req.get('authorization') || '';
  const token = header.replace(/^Bearer\s+/i, '').trim();
  const userId = db.tokens[token];
  const user = userId && db.users.find((u) => u.id === userId);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  req.user = user;
  req.token = token;
  next();
}

// Re-export id so routes can mint ids without importing db directly when convenient.
export { id };
