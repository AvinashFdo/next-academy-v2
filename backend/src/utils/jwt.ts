import jwt from 'jsonwebtoken';
import crypto from 'crypto';

export interface JwtPayload {
  id: string;
  email: string;
  role: string;
}

export const signToken = (payload: JwtPayload): string => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET environment variable is not set');
  const expiresIn = (process.env.JWT_EXPIRES_IN || '7d') as `${number}${'s' | 'm' | 'h' | 'd' | 'w' | 'y'}`;
  return jwt.sign(payload, secret, { expiresIn, algorithm: 'HS256' });
};

export const verifyToken = (token: string): JwtPayload => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET environment variable is not set');
  // Only HS256, the algorithm tokens are signed with: HS384/HS512 (or anything else) is refused.
  return jwt.verify(token, secret, { algorithms: ['HS256'] }) as JwtPayload;
};

// In-memory store for serve tokens (use Redis in production)
// Token -> { userId, lessonId, expiresAt }
const serveTokenStore = new Map<string, {
  userId: string;
  lessonId: string;
  expiresAt: number;
}>();

export const generateServeToken = (
  userId: string,
  lessonId: string
): string => {
  const token = crypto.randomBytes(32).toString('hex');
  serveTokenStore.set(token, {
    userId,
    lessonId,
    expiresAt: Date.now() + 5 * 60 * 1000, // 5 minutes
  });
  return token;
};

export const consumeServeToken = (
  token: string
): { userId: string; lessonId: string } | null => {
  const entry = serveTokenStore.get(token);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    serveTokenStore.delete(token);
    return null;
  }
  // Single use - delete after consuming
  serveTokenStore.delete(token);
  return { userId: entry.userId, lessonId: entry.lessonId };
};

// Clean up expired tokens every 10 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, value] of serveTokenStore.entries()) {
    if (now > value.expiresAt) {
      serveTokenStore.delete(key);
    }
  }
}, 10 * 60 * 1000);
