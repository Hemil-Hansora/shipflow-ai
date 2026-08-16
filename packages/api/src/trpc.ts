import { LimitExceededError } from '@shipflow/billing';
import { TRPCError, initTRPC } from '@trpc/server';
import superjson from 'superjson';
import { ZodError } from 'zod';
import type { TrpcContext } from './context';

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        zodError: error.cause instanceof ZodError ? error.cause.flatten() : null,
        limit: error.cause instanceof LimitExceededError ? error.cause.limit : null,
      },
    };
  },
});

export const createCallerFactory = t.createCallerFactory;
export const router = t.router;
export const publicProcedure = t.procedure;

/** Converts billing limit errors into typed FORBIDDEN responses for the UI. */
const limitMiddleware = t.middleware(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error instanceof LimitExceededError) {
      throw new TRPCError({ code: 'FORBIDDEN', message: error.message, cause: error });
    }
    throw error;
  }
});

export const protectedProcedure = t.procedure.use(limitMiddleware).use(({ ctx, next }) => {
  if (!ctx.session) {
    throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Sign in to continue.' });
  }
  return next({ ctx: { ...ctx, session: ctx.session, user: ctx.session.user } });
});

/** Every tenant-scoped query must go through this procedure. */
export const orgProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  if (!ctx.organizationId) {
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: 'Create a workspace before continuing.',
    });
  }
  const membership = await ctx.db.member.findFirst({
    where: { organizationId: ctx.organizationId, userId: ctx.session.user.id },
    select: { role: true },
  });
  if (!membership) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'You are not a member of this workspace.' });
  }
  return next({
    ctx: { ...ctx, organizationId: ctx.organizationId, role: membership.role },
  });
});

export const adminProcedure = orgProcedure.use(({ ctx, next }) => {
  if (!['owner', 'admin'].includes(ctx.role)) {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Admin access required.' });
  }
  return next();
});
