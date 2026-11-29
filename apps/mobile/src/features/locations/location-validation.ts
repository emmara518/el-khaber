/**
 * Pure draft validation for the locations form (Arabic copy).
 *
 * Mirrors the server contract (label required, max 128; address parts
 * optional, address text max 2000). Kept free of React so the screen stays
 * presentation-only and the rules are trivially inspectable.
 */

import type { LocationInput } from './location-types';

export interface LocationDraft {
  readonly label: string;
  readonly addressText: string;
  readonly city: string;
  readonly region: string;
}

export type LocationDraftField = keyof LocationDraft;
export type LocationDraftErrors = Partial<Record<LocationDraftField, string>>;

export const EMPTY_LOCATION_DRAFT: LocationDraft = {
  label: '',
  addressText: '',
  city: '',
  region: '',
};

const MAX_LABEL = 128;
const MAX_ADDRESS = 2000;
const MAX_CITY = 128;
const MAX_REGION = 128;

export function validateLocationDraft(draft: LocationDraft): LocationDraftErrors {
  const errors: LocationDraftErrors = {};
  const label = draft.label.trim();
  if (label.length === 0) {
    errors.label = 'أدخل اسم الموقع.';
  } else if (label.length > MAX_LABEL) {
    errors.label = 'يجب ألا يتجاوز اسم الموقع ١٢٨ حرفًا.';
  }
  if (draft.addressText.trim().length > MAX_ADDRESS) {
    errors.addressText = 'يجب ألا يتجاوز العنوان التفصيلي ٢٠٠٠ حرف.';
  }
  if (draft.city.trim().length > MAX_CITY) {
    errors.city = 'يجب ألا يتجاوز اسم المدينة ١٢٨ حرفًا.';
  }
  if (draft.region.trim().length > MAX_REGION) {
    errors.region = 'يجب ألا يتجاوز اسم المنطقة ١٢٨ حرفًا.';
  }
  return errors;
}

/** Create payload: optional empty parts are omitted, never sent as "". */
export function toCreateLocationInput(draft: LocationDraft): LocationInput {
  const addressText = draft.addressText.trim();
  const city = draft.city.trim();
  const region = draft.region.trim();
  return {
    label: draft.label.trim(),
    ...(addressText.length > 0 ? { addressText } : {}),
    ...(city.length > 0 ? { city } : {}),
    ...(region.length > 0 ? { region } : {}),
  };
}

/**
 * Update payload: every editable field is sent so clearing a field is a
 * real, explicit mutation (the PATCH contract accepts empty strings).
 */
export function toUpdateLocationInput(draft: LocationDraft): LocationInput {
  return {
    label: draft.label.trim(),
    addressText: draft.addressText.trim(),
    city: draft.city.trim(),
    region: draft.region.trim(),
  };
}
