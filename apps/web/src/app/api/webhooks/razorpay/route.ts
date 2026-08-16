import { verifyRazorpaySignature } from '@shipflow/billing';
import { type SubscriptionStatus, db } from '@shipflow/db';
import { NextResponse } from 'next/server';

type RazorpaySubscriptionEvent = {
  event: string;
  payload?: {
    subscription?: {
      entity?: {
        id?: string;
        status?: string;
        current_start?: number;
        current_end?: number;
        notes?: { organizationId?: string };
      };
    };
  };
};

const STATUS_MAP: Record<string, SubscriptionStatus> = {
  'subscription.activated': 'ACTIVE',
  'subscription.charged': 'ACTIVE',
  'subscription.authenticated': 'PENDING',
  'subscription.pending': 'HALTED',
  'subscription.halted': 'HALTED',
  'subscription.cancelled': 'CANCELLED',
  'subscription.completed': 'EXPIRED',
};

export async function POST(request: Request) {
  const payload = await request.text();
  const signature = request.headers.get('x-razorpay-signature');
  if (!verifyRazorpaySignature(payload, signature)) {
    return NextResponse.json({ error: 'invalid signature' }, { status: 401 });
  }

  const body = JSON.parse(payload) as RazorpaySubscriptionEvent;
  const entity = body.payload?.subscription?.entity;
  const status = STATUS_MAP[body.event];

  if (entity?.id && status) {
    const subscription = await db.subscription.findFirst({
      where: { razorpaySubscriptionId: entity.id },
      select: { id: true },
    });
    if (subscription) {
      await db.subscription.update({
        where: { id: subscription.id },
        data: {
          status,
          currentPeriodEnd: entity.current_end ? new Date(entity.current_end * 1000) : null,
          cancelAtPeriodEnd: status === 'CANCELLED',
        },
      });
      await db.webhookEvent.create({
        data: {
          provider: 'razorpay',
          deliveryId: `${entity.id}:${body.event}:${Date.now()}`,
          eventType: body.event,
          payload: JSON.parse(payload) as object,
          processed: true,
        },
      });
    }
  }

  return NextResponse.json({ received: true });
}
