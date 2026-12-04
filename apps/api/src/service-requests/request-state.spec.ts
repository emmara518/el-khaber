/**
 * Unit tests for the approved Phase-C service-request lifecycle policy.
 * Pure logic only — no database, no HTTP.
 */

import { describe, expect, it } from 'vitest';

import {
  CUSTOMER_TRANSITIONS,
  TECHNICIAN_TRANSITIONS,
  canReopen,
  isAdminOverrideAllowed,
  isConversationReadOnly,
  isTerminalStatus,
  rulesFor,
} from './request-state';

const statuses = [
  'pending',
  'accepted',
  'on_the_way',
  'in_progress',
  'completed',
  'cancelled',
  'rejected',
] as const;

describe('technician transitions', () => {
  it('accepts only pending → accepted', () => {
    expect(TECHNICIAN_TRANSITIONS.accept).toEqual([
      { from: 'pending', to: 'accepted', stamp: 'acceptedAt' },
    ]);
  });

  it('rejects pending/accepted into the DISTINCT rejected status', () => {
    expect(TECHNICIAN_TRANSITIONS.reject).toEqual([
      { from: 'pending', to: 'rejected' },
      { from: 'accepted', to: 'rejected' },
    ]);
  });

  it('never uses cancelled for a technician rejection', () => {
    for (const rule of TECHNICIAN_TRANSITIONS.reject) {
      expect(rule.to).toBe('rejected');
      expect(rule.to).not.toBe('cancelled');
    }
  });

  it('rejects nothing from terminal states', () => {
    const sources = TECHNICIAN_TRANSITIONS.reject.map((rule) => rule.from);
    for (const terminal of ['completed', 'cancelled', 'rejected'] as const) {
      expect(sources).not.toContain(terminal);
    }
  });

  it('keeps the forward chain intact', () => {
    expect(TECHNICIAN_TRANSITIONS.start).toEqual([
      { from: 'accepted', to: 'on_the_way', stamp: 'startedAt' },
      { from: 'on_the_way', to: 'in_progress' },
    ]);
    expect(TECHNICIAN_TRANSITIONS.complete).toEqual([
      { from: 'in_progress', to: 'completed', stamp: 'completedAt' },
    ]);
  });
});

describe('customer transitions', () => {
  it('cancels only pending/accepted and never rejects', () => {
    expect(CUSTOMER_TRANSITIONS.cancel).toEqual([
      { from: 'pending', to: 'cancelled', stamp: 'cancelledAt' },
      { from: 'accepted', to: 'cancelled', stamp: 'cancelledAt' },
    ]);
    expect(CUSTOMER_TRANSITIONS.reject).toEqual([]);
  });

  it('cannot cancel a rejected request', () => {
    expect(CUSTOMER_TRANSITIONS.cancel.map((rule) => rule.from)).not.toContain('rejected');
  });

  it('gives merchants no lifecycle transitions', () => {
    for (const action of ['accept', 'reject', 'start', 'complete', 'cancel'] as const) {
      expect(rulesFor('merchant', action)).toEqual([]);
    }
  });
});

describe('terminal semantics', () => {
  it('treats completed/cancelled/rejected as terminal', () => {
    for (const status of statuses) {
      expect(isTerminalStatus(status)).toBe(
        status === 'completed' || status === 'cancelled' || status === 'rejected',
      );
    }
  });

  it('reopens ONLY rejected', () => {
    expect(canReopen('rejected')).toBe(true);
    for (const status of [
      'pending',
      'accepted',
      'on_the_way',
      'in_progress',
      'completed',
      'cancelled',
    ] as const) {
      expect(canReopen(status)).toBe(false);
    }
  });
});

describe('admin override guard', () => {
  it('allows active-state corrections', () => {
    expect(isAdminOverrideAllowed('pending', 'cancelled')).toBe(true);
    expect(isAdminOverrideAllowed('accepted', 'in_progress')).toBe(true);
    expect(isAdminOverrideAllowed('in_progress', 'completed')).toBe(true);
  });

  it('never targets pending or rejected', () => {
    expect(isAdminOverrideAllowed('accepted', 'pending')).toBe(false);
    expect(isAdminOverrideAllowed('in_progress', 'rejected')).toBe(false);
  });

  it('never leaves a terminal state', () => {
    for (const terminal of ['completed', 'cancelled', 'rejected'] as const) {
      for (const to of statuses) {
        if (to === terminal) continue;
        expect(isAdminOverrideAllowed(terminal, to)).toBe(false);
      }
    }
  });
});

describe('conversation read-only policy', () => {
  it('is read-only only for rejected requests', () => {
    expect(isConversationReadOnly('rejected')).toBe(true);
    for (const status of [
      'pending',
      'accepted',
      'on_the_way',
      'in_progress',
      'completed',
      'cancelled',
    ]) {
      expect(isConversationReadOnly(status)).toBe(false);
    }
  });
});
