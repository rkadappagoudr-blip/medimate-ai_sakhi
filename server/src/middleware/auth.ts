// ============================================
// MediMate AI - JWT Authentication Middleware
// ============================================

import '../config/env.js';
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import type { UserRole } from '../../../shared/types.js';

const JWT_SECRET = process.env.JWT_SECRET || 'medimate-dev-secret-change-in-production';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'medimate-refresh-secret-change-in-production';
const ACCESS_TOKEN_EXPIRY = process.env.JWT_EXPIRY || process.env.ACCESS_TOKEN_EXPIRY || '1h';
const REFRESH_TOKEN_EXPIRY = process.env.JWT_REFRESH_EXPIRY || process.env.REFRESH_TOKEN_EXPIRY || '7d';

export interface JwtPayload {
  userId: string;
  email: string;
  roles: UserRole[];
  activeRole: UserRole;
}

// Extend Express Request to include user
declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}

/**
 * Generate access and refresh tokens for a user.
 */
export function generateTokens(payload: JwtPayload): { accessToken: string; refreshToken: string } {
  const accessToken = jwt.sign(payload, JWT_SECRET, {
    expiresIn: ACCESS_TOKEN_EXPIRY,
  } as jwt.SignOptions);

  const refreshToken = jwt.sign(payload, JWT_REFRESH_SECRET, {
    expiresIn: REFRESH_TOKEN_EXPIRY,
  } as jwt.SignOptions);

  return { accessToken, refreshToken };
}

/**
 * Verify an access token and return the payload.
 */
export function verifyAccessToken(token: string): JwtPayload {
  return jwt.verify(token, JWT_SECRET) as JwtPayload;
}

/**
 * Verify a refresh token and return the payload.
 */
export function verifyRefreshToken(token: string): JwtPayload {
  return jwt.verify(token, JWT_REFRESH_SECRET) as JwtPayload;
}

/**
 * Middleware: Authenticate a request using a Bearer token.
 */
export function authenticateToken(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    res.status(401).json({ success: false, error: 'Authentication required. No token provided.' });
    return;
  }

  try {
    const payload = verifyAccessToken(token);
    req.user = payload;
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      res.status(401).json({ success: false, error: 'Token expired. Please refresh your token.' });
      return;
    }
    res.status(403).json({ success: false, error: 'Invalid token.' });
    return;
  }
}

/**
 * Middleware: Authenticate a request using a Bearer token, or optional `?token=` query param
 * (used for inline document/media `<img src>` / `<iframe src>` / download links).
 */
export function authenticateTokenOrQuery(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const headerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const queryToken = typeof req.query.token === 'string' && req.query.token.trim() ? req.query.token.trim() : null;
  const token = headerToken || queryToken;

  if (!token) {
    res.status(401).json({ success: false, error: 'Authentication required. No token provided.' });
    return;
  }

  try {
    req.user = verifyAccessToken(token);
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      res.status(401).json({ success: false, error: 'Token expired. Please refresh your token.' });
      return;
    }
    res.status(403).json({ success: false, error: 'Invalid token.' });
  }
}

/**
 * Middleware: Optional token authentication.
 * If a valid Bearer token is present, populates req.user.
 * If token is missing, expired, or invalid, leaves req.user undefined and continues.
 */
export function authenticateOptional(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (token) {
    try {
      const payload = verifyAccessToken(token);
      req.user = payload;
    } catch {
      req.user = undefined;
    }
  }

  next();
}

/**
 * Middleware factory: Require the user to have one of the specified roles.
 */
export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: 'Authentication required.' });
      return;
    }

    const hasRole = roles.some(role => req.user!.roles.includes(role));
    if (!hasRole) {
      res.status(403).json({ success: false, error: `Access denied. Required role: ${roles.join(' or ')}` });
      return;
    }

    next();
  };
}
