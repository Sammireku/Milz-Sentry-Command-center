import type { Request, Response, NextFunction } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'node:fs';
import path from 'node:path';
import type { EventStore } from './db';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  role: 'admin' | 'analyst';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

let firebaseProjectId: string | null = null;
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (raw?.projectId && raw.projectId !== 'remixed-project-id') {
      firebaseProjectId = raw.projectId;
    }
  }
} catch {
  firebaseProjectId = null;
}

if (!firebaseProjectId && process.env.FIREBASE_PROJECT_ID) {
  firebaseProjectId = process.env.FIREBASE_PROJECT_ID;
}

function getFirebaseAdminAuth() {
  if (!firebaseProjectId) return null;
  const app = getApps().length ? getApp() : initializeApp({ projectId: firebaseProjectId });
  return getAuth(app);
}

export function createAuthMiddleware(store: EventStore) {
  const adminEmail = (process.env.ADMIN_EMAIL || 'mmzzdevs@gmail.com').trim().toLowerCase();

  async function resolveUser(req: Request): Promise<AuthenticatedUser | null> {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (!token) return null;

    const adminAuth = getFirebaseAdminAuth();
    if (!adminAuth) return null;

    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email || decoded.email_verified !== true) {
      return null;
    }
    const email = decoded.email.trim().toLowerCase();
    const isBootstrapAdmin = email === adminEmail;
    const invite = store.isEmailInvited(email);

    if (!isBootstrapAdmin && !invite.invited) {
      return null;
    }

    return {
      uid: decoded.uid,
      email,
      role: isBootstrapAdmin || invite.role === 'admin' ? 'admin' : 'analyst',
    };
  }

  const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await resolveUser(req);
      if (!user) {
        return res.status(401).json({ error: 'Authentication and team invite required' });
      }
      req.user = user;
      next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired authentication token' });
    }
  };

  const requireAdmin = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await resolveUser(req);
      if (!user) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      if (user.role !== 'admin') {
        return res.status(403).json({ error: 'Admin privileges required' });
      }
      req.user = user;
      next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired authentication token' });
    }
  };

  return { requireAuth, requireAdmin, adminEmail };
}
