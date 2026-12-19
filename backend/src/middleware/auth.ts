import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { RowDataPacket } from 'mysql2/promise';
import { pool } from '../config/db';
import { env } from '../config/env';
import { AuthPayload, RoleCode } from '../types/models';

export interface AuthenticatedRequest extends Request {
  user?: AuthPayload;
}

export function extractAuthUser(req: Request): AuthPayload | undefined {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return undefined;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return undefined;
  try {
    return jwt.verify(token, env.jwtSecret) as AuthPayload;
  } catch {
    return undefined;
  }
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const payload = extractAuthUser(req);
  if (!payload) {
    req.user = undefined;
    next();
    return;
  }

  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT u.id, u.is_active, r.code AS role_code
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.id = ? LIMIT 1`,
      [payload.userId]
    );
    if (rows.length === 0 || !rows[0].is_active) {
      res.status(401).json({ error: 'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa.' });
      return;
    }
    req.user = {
      userId: rows[0].id,
      email: payload.email,
      role: rows[0].role_code as RoleCode,
    };
    next();
  } catch {
    res.status(500).json({ error: 'Lỗi xác thực tài khoản.' });
  }
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const payload = extractAuthUser(req);
  if (!payload) {
    res.status(401).json({ error: 'Vui lòng đăng nhập để thực hiện thao tác này.' });
    return;
  }

  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT u.id, u.is_active, r.code AS role_code
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.id = ? LIMIT 1`,
      [payload.userId]
    );
    if (rows.length === 0 || !rows[0].is_active) {
      res.status(401).json({ error: 'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa.' });
      return;
    }
    req.user = {
      userId: rows[0].id,
      email: payload.email,
      role: rows[0].role_code as RoleCode,
    };
    next();
  } catch {
    res.status(500).json({ error: 'Lỗi xác thực tài khoản.' });
  }
}

export function requireRole(roles: RoleCode[]): (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
export function requireRole(...roles: RoleCode[]): (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
export function requireRole(
  first: RoleCode[] | RoleCode,
  ...rest: RoleCode[]
) {
  const allowedRoles: RoleCode[] = Array.isArray(first) ? first : [first, ...rest];

  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    await requireAuth(req, res, () => {
      if (!req.user) return;
      if (!allowedRoles.includes(req.user.role)) {
        res.status(403).json({
          error: `Vai trò ${req.user.role} không có quyền truy cập chức năng này.`,
        });
        return;
      }
      next();
    });
  };
}
