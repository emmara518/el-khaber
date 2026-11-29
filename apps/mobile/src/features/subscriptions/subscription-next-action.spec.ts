import { describe, expect, it } from 'vitest';

import { canSelectPlan, isPlanCurrent, subscribeNextAction } from './subscription-types';

import type { CurrentSubscription, SubscriptionPlan } from './subscription-types';

function plan(overrides: Partial<SubscriptionPlan> = {}): SubscriptionPlan {
  return {
    id: 'plan-free',
    code: 'FREE',
    nameAr: 'الباقة الأساسية',
    price: 0,
    currency: 'EGP',
    billingInterval: 'monthly',
    role: 'customer',
    ...overrides,
  };
}

function current(overrides: Partial<CurrentSubscription> = {}): CurrentSubscription {
  return {
    id: 'sub-1',
    status: 'active',
    statusAr: 'نشطة',
    planNameAr: 'باقة المحترف',
    planId: 'plan-pro',
    price: 199,
    currency: 'EGP',
    billingInterval: 'monthly',
    renewalEnabled: true,
    currentPeriodEnd: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('subscription plan next-action mapping', () => {
  it('marks the current active plan with its renewal state', () => {
    const action = subscribeNextAction(plan({ id: 'plan-pro' }), current());
    expect(action.kind).toBe('current');
    expect(action.labelAr).toContain('باقتك الحالية');
    expect(action.labelAr).toContain('التجديد مفعّل');
  });

  it('reports renewal stopped for the current plan after cancel', () => {
    const action = subscribeNextAction(
      plan({ id: 'plan-pro' }),
      current({ renewalEnabled: false }),
    );
    expect(action.labelAr).toContain('التجديد موقوف');
  });

  it('marks other plans as available through the manual payment flow', () => {
    const action = subscribeNextAction(plan(), current());
    expect(action.kind).toBe('available');
    expect(action.labelAr).toContain('الدفع اليدوي');
  });

  it('marks plans available even without a current subscription', () => {
    const action = subscribeNextAction(plan(), null);
    expect(action.kind).toBe('available');
  });

  it('treats a duplicate plan row with the same offering identity as current', () => {
    const duplicate = plan({
      id: 'plan-pro-legacy',
      nameAr: 'باقة المحترف',
      price: 199,
    });
    const active = current();

    expect(isPlanCurrent(duplicate, active)).toBe(true);
    expect(canSelectPlan(duplicate, active)).toBe(false);
    expect(subscribeNextAction(duplicate, active).kind).toBe('current');
  });

  it('keeps the current plan non-selectable even when the row id matches', () => {
    const active = current();
    expect(canSelectPlan(plan({ id: 'plan-pro' }), active)).toBe(false);
  });
});
