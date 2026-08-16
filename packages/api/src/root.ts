import { billingRouter } from './routers/billing';
import { organizationRouter } from './routers/organization';
import { prdRouter } from './routers/prd';
import { pullRequestRouter } from './routers/pullRequest';
import { releaseRouter } from './routers/release';
import { repositoryRouter } from './routers/repository';
import { requestRouter } from './routers/request';
import { taskRouter } from './routers/task';
import { workflowRouter } from './routers/workflow';
import { router } from './trpc';

export const appRouter = router({
  organization: organizationRouter,
  request: requestRouter,
  prd: prdRouter,
  task: taskRouter,
  repository: repositoryRouter,
  pullRequest: pullRequestRouter,
  release: releaseRouter,
  billing: billingRouter,
  workflow: workflowRouter,
});

export type AppRouter = typeof appRouter;
