import { appRouter, createTrpcContext } from '@shipflow/api';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';

function handler(request: Request) {
  return fetchRequestHandler({
    endpoint: '/api/trpc',
    req: request,
    router: appRouter,
    createContext: () => createTrpcContext({ headers: request.headers }),
    onError({ error, path }) {
      if (error.code === 'INTERNAL_SERVER_ERROR') {
        console.error(`tRPC failure on ${path ?? '<no-path>'}:`, error.cause ?? error);
      }
    },
  });
}

export { handler as GET, handler as POST };
