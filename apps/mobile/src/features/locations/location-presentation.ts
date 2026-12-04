/**
 * Presentation helpers for saved locations.
 *
 * Only real, non-empty API fields are rendered — a missing address part
 * never leaves a dangling separator. Labels are required on create, but
 * older/imported rows may carry a null label, so the display falls back to
 * neutral copy instead of an empty card title.
 */

import { formatArNumber, joinNonEmpty } from '../../lib/api-format';

import type { CustomerLocation } from './location-types';

export function locationDisplayName(location: CustomerLocation): string {
  const label = location.label.trim();
  return label.length > 0 ? label : 'موقع محفوظ';
}

export function locationDetailLine(location: CustomerLocation): string {
  return joinNonEmpty([location.addressText, location.city, location.region], '، ');
}

/** Arabic count copy for the list heading (0/1/2/3–10/11+). */
export function locationCountLabel(count: number): string {
  if (count <= 0) return 'لا مواقع محفوظة';
  if (count === 1) return 'موقع واحد';
  if (count === 2) return 'موقعان';
  if (count <= 10) return `${formatArNumber(count)} مواقع`;
  return `${formatArNumber(count)} موقعًا`;
}
