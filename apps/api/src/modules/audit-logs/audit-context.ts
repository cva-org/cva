import type { AuthContext } from '#/common/auth/auth-context.js';
import type { Request } from 'express';
import type { AuditContext, Operator } from './audit-logs.model.js';

export function auditContext({ userId }: AuthContext, req: Request): AuditContext {
  return { actorId: userId, ipAddress: req.ip, requestId: req.id ? String(req.id) : undefined };
}

export function operator(auth: AuthContext, req: Request): Operator {
  return { auth, actor: auditContext(auth, req) };
}
