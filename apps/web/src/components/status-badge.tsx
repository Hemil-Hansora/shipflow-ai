import { Badge } from '@shipflow/ui';
import { humanize } from '~/lib/format';

type Variant = 'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'destructive';

const VARIANTS: Record<string, Variant> = {
  NEW: 'secondary',
  TRIAGING: 'warning',
  NEEDS_CLARIFICATION: 'warning',
  ALREADY_EXISTS: 'outline',
  DECLINED: 'destructive',
  PRD_DRAFTING: 'warning',
  PRD_READY: 'default',
  PLANNED: 'default',
  IN_DEVELOPMENT: 'default',
  IN_REVIEW: 'warning',
  SHIPPED: 'success',
  DRAFT: 'secondary',
  REVIEW: 'warning',
  APPROVED: 'success',
  REJECTED: 'destructive',
  PROPOSED: 'secondary',
  BACKLOG: 'outline',
  TODO: 'outline',
  IN_PROGRESS: 'default',
  DONE: 'success',
  PENDING: 'secondary',
  QUEUED: 'secondary',
  RUNNING: 'warning',
  READY: 'success',
  FIX_NEEDED: 'destructive',
  FAILED: 'destructive',
  COMPLETED: 'success',
  BLOCKING: 'destructive',
  NON_BLOCKING: 'warning',
  OPEN: 'destructive',
  RESOLVED: 'success',
  WAIVED: 'outline',
  READY_FOR_APPROVAL: 'warning',
  BUILD: 'success',
  DECLINE: 'destructive',
  CLARIFY: 'warning',
  EXISTS: 'outline',
};

export function StatusBadge({ value }: { value: string }) {
  return <Badge variant={VARIANTS[value] ?? 'secondary'}>{humanize(value)}</Badge>;
}
