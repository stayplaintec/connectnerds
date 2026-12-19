import type { NextRequest } from 'next/server';
import { fail } from './envelope';
import { ApiError } from './errors';
import { authenticate, bearerToken } from './auth';
import { hasRole, type Principal, type Role } from './permissions';

type Access = 'public' | 'optional' | 'authenticated' | { roles: Role[] };

interface Ctx<P> { req: NextRequest; principal: P; token: string | null; params: Record<string, string> }

/**
 * Wraps a route handler with auth, role checks and uniform error envelopes.
 * Role checks always run server-side against DB roles.
 */
export function route<A extends Access>(
  access: A,
  fn: (ctx: Ctx<A extends 'public' | 'optional' ? Principal | null : Principal>) => Promise<Response>
) {
  return async (req: NextRequest, routeCtx?: { params?: Record<string, string> }) => {
    try {
      let principal: Principal | null = null;
      let token: string | null = null;
      if (access === 'optional' && bearerToken(req)) {
        const a = await authenticate(req);
        principal = a.principal;
        token = a.token;
      } else if (access !== 'public' && access !== 'optional') {
        const a = await authenticate(req);
        principal = a.principal;
        token = a.token;
        if (typeof access === 'object' && !hasRole(principal, ...access.roles)) {
          throw new ApiError('forbidden', 'You do not have access to this resource.');
        }
      }
      return await fn({ req, principal: principal as never, token, params: routeCtx?.params ?? {} });
    } catch (err) {
      return fail(err);
    }
  };
}
