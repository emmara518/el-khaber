/**
 * Shared types for the admin operations console.
 */

export type Tab =
  | 'metrics'
  | 'users'
  | 'technicians'
  | 'merchants'
  | 'kyc'
  | 'requests'
  | 'reviews'
  | 'plans'
  | 'payments'
  | 'grants'
  | 'notify'
  | 'audit';

export interface Row {
  id: string;
  [key: string]: unknown;
}

export type DetailStatus = 'idle' | 'loading' | 'error';

/** Shared mutation handler: confirmation message is optional. */
export type OnAction = (
  path: string,
  body: unknown,
  successAr: string,
  confirmAr?: string,
) => void;
