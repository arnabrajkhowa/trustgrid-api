import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../utils/tokens';

export function requireAuth(req: Request & { userId?: string }, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const token = header.slice('Bearer '.length);
  try {
    const { userId } = verifyAccessToken(token);
    req.userId = userId;
    next();
  } catch {
    res.status(401).json({ error: 'unauthorized' });
  }
}
