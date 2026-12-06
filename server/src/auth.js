import jwt from 'jsonwebtoken';
import { models } from './db.js';

const PLACEHOLDER_SECRET = 'replace-with-a-secure-random-secret-key-32-chars';

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || typeof secret !== 'string' || !secret.trim() || secret.trim() === PLACEHOLDER_SECRET) {
    throw new Error(
      'Server configuration error: JWT_SECRET environment variable is missing or invalid. Set a strong secret in server/.env before starting the server.'
    );
  }
  return secret;
}

export function signToken(user) {
  return jwt.sign(
    {
      id: user._id,
      email: user.email,
      name: user.name,
      role: user.role || 'customer',
      isVerifiedDemo: user.isVerifiedDemo
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

export function verifyToken(token) {
  return jwt.verify(token, getJwtSecret());
}

export async function resolveAuthenticatedAccount(decoded) {
  if (!decoded || !decoded.id) return null;
  if (decoded.role === 'delivery_partner') {
    return models.DeliveryAccount.findById(decoded.id);
  }
  return models.User.findById(decoded.id);
}

export async function authMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required. No token provided.' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = verifyToken(token);

    const user = await resolveAuthenticatedAccount(decoded);
    if (!user) {
      return res.status(401).json({ error: 'User no longer exists.' });
    }

    req.user = user;
    next();
  } catch (err) {
    if (err.message && err.message.startsWith('Server configuration error:')) {
      return res.status(500).json({ error: 'Authentication service is not configured.' });
    }
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export async function optionalAuthMiddleware(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      const decoded = verifyToken(token);
      const user = await resolveAuthenticatedAccount(decoded);
      if (user) {
        req.user = user;
      }
    }
  } catch (err) {
    // optional, ignore invalid/expired tokens
  }
  next();
}

export function requireRole(allowedRoles) {
  const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const userRole = req.user.role || 'customer';
    if (!roles.includes(userRole)) {
      return res.status(403).json({
        error: `Access denied. Your account type (${userRole}) is not permitted to perform this action.`,
        requiredRoles: roles,
        currentRole: userRole
      });
    }
    next();
  };
}

export const STANDARD_USER_ROLES = ['customer', 'provider', 'user'];

export function isStandardUserRole(role) {
  return STANDARD_USER_ROLES.includes(String(role || 'customer').toLowerCase());
}

export const standardUserMiddleware = [authMiddleware, requireRole(STANDARD_USER_ROLES)];
export const providerAuthMiddleware = standardUserMiddleware;
export const deliveryAuthMiddleware = [authMiddleware, requireRole(['delivery_partner'])];
