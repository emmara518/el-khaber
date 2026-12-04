/**
 * WP-6B presentation tests: raw backend codes (currency/interval) must never
 * be rendered; approved values map to Arabic, unknown values are omitted.
 * Empty-state copy must be honest Arabic (docs/04 §23, docs/08 §15).
 */

import { describe, expect, it } from 'vitest';

import {
  currencyLabelAr,
  intervalLabelAr,
  priceLineAr,
  subscriptionEmptyStateAr,
} from './subscription-presentation';

describe('subscription presentation (WP-6B)', () => {
  it('maps EGP to Arabic', () => {
    expect(currencyLabelAr('EGP')).toBe('جنيه مصري');
    expect(currencyLabelAr('egp')).toBe('جنيه مصري');
  });

  it('does not map unmapped currencies (never exposes the raw code)', () => {
    expect(currencyLabelAr('USD')).toBeNull();
    expect(currencyLabelAr('SAR')).toBeNull();
  });

  it('maps month/year intervals to Arabic', () => {
    expect(intervalLabelAr('monthly')).toBe('شهري');
    expect(intervalLabelAr('month')).toBe('شهري');
    expect(intervalLabelAr('yearly')).toBe('سنوي');
    expect(intervalLabelAr('annual')).toBe('سنوي');
  });

  it('does not map unknown intervals', () => {
    expect(intervalLabelAr('weekly')).toBeNull();
  });

  it('builds an Arabic price line with no raw tokens', () => {
    expect(priceLineAr(199, 'EGP', 'monthly')).toBe('199 جنيه مصري · شهري');
    // Unmapped currency/interval tokens are omitted, never shown raw.
    expect(priceLineAr(199, 'SAR', 'monthly')).toBe('199 · شهري');
    expect(priceLineAr(0, 'SAR', 'weekly')).toBe('0');
  });

  it('groups large prices consistently', () => {
    expect(priceLineAr(1450, 'EGP', 'monthly')).toContain('1,450');
  });
});

describe('subscription empty-state copy (WP-6B, docs/04 §23)', () => {
  it('gives the plans section an honest Arabic empty title with a retry hint', () => {
    const state = subscriptionEmptyStateAr('plans');
    expect(state.title).toBe('لا توجد باقات متاحة حاليًا.');
    expect(state.body).toContain('إعادة المحاولة');
  });

  it('describes the requests section without inventing history', () => {
    const state = subscriptionEmptyStateAr('requests');
    expect(state.title).toBe('لا توجد طلبات دفع سابقة.');
    expect(state.body.length).toBeGreaterThan(0);
  });

  it('never promises prices, activation timing, or guaranteed plans', () => {
    for (const state of [subscriptionEmptyStateAr('plans'), subscriptionEmptyStateAr('requests')]) {
      expect(`${state.title} ${state.body}`).not.toMatch(/سعر|تفعيل تلقائي|ضمان/);
      // All copy is Arabic-first.
      expect(/[\u0600-\u06FF]/.test(state.title)).toBe(true);
      expect(/[\u0600-\u06FF]/.test(state.body)).toBe(true);
    }
  });
});
