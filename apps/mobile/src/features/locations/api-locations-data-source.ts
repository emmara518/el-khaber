/**
 * Real API `LocationsDataSource`.
 *
 * Endpoints (docs/07_API.md §8 + the customer-location management contract):
 *   GET    /locations?page=1&limit=100   own locations (archived excluded)
 *   POST   /locations                   create (label required)
 *   PATCH  /locations/:id               partial update (owner only)
 *   DELETE /locations/:id               soft-delete (owner only)
 *   GET    /customer/profile            read `preferredLocationId`
 *   PATCH  /customer/profile            set/clear `preferred_location_id`
 *
 * No optimistic state is invented here: every mutation returns the server
 * DTO (or an explicit void for delete). Errors are normalized to Arabic,
 * user-safe copy at this boundary.
 */

import { ApiError, getApi } from '../../lib/api-client';
import { toUserMessage } from '../../lib/api-error';

import type { CustomerLocation, LocationInput, LocationsDataSource } from './location-types';
import type { CustomerProfileDto, LocationDto } from '@khabir/shared-types';

const LOCATIONS_PATH = '/locations?page=1&limit=100';
const CUSTOMER_PROFILE_PATH = '/customer/profile';

const LIST_FALLBACK_AR = 'تعذر تحميل المواقع. تحقق من اتصالك وحاول مرة أخرى.';
const SAVE_FALLBACK_AR = 'تعذر حفظ الموقع. حاول مرة أخرى.';
const DELETE_FALLBACK_AR = 'تعذر حذف الموقع. حاول مرة أخرى.';
const DEFAULT_FALLBACK_AR = 'تعذر تحديث الموقع الافتراضي. حاول مرة أخرى.';
const PROFILE_FALLBACK_AR = 'تعذر تحميل الموقع الافتراضي. حاول مرة أخرى.';

function normalizeId(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function mapLocation(dto: LocationDto): CustomerLocation {
  return {
    id: dto.id,
    label: dto.label ?? '',
    addressText: dto.addressText,
    city: dto.city,
    region: dto.region,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
  };
}

function requestBody(input: LocationInput): Record<string, string> {
  return {
    label: input.label,
    ...(input.addressText !== undefined ? { address_text: input.addressText } : {}),
    ...(input.city !== undefined ? { city: input.city } : {}),
    ...(input.region !== undefined ? { region: input.region } : {}),
  };
}

export class ApiLocationsDataSource implements LocationsDataSource {
  async listLocations(): Promise<ReadonlyArray<CustomerLocation>> {
    try {
      const res = await getApi().request<LocationDto[]>('GET', LOCATIONS_PATH);
      return res.data.map(mapLocation);
    } catch (err: unknown) {
      throw new Error(toUserMessage(err, LIST_FALLBACK_AR));
    }
  }

  async getPreferredLocationId(): Promise<string | null> {
    try {
      const res = await getApi().request<CustomerProfileDto>('GET', CUSTOMER_PROFILE_PATH);
      return normalizeId(res.data.preferredLocationId);
    } catch (err: unknown) {
      // A deployment without the customer-profile read must not block the
      // locations list itself. The screen surfaces non-blocking copy for any
      // preference failure; no default is fabricated.
      if (err instanceof ApiError && err.status === 404) {
        return null;
      }
      throw new Error(toUserMessage(err, PROFILE_FALLBACK_AR));
    }
  }

  async createLocation(input: LocationInput): Promise<CustomerLocation> {
    try {
      const res = await getApi().request<LocationDto>('POST', '/locations', requestBody(input));
      return mapLocation(res.data);
    } catch (err: unknown) {
      throw new Error(toUserMessage(err, SAVE_FALLBACK_AR));
    }
  }

  async updateLocation(id: string, input: LocationInput): Promise<CustomerLocation> {
    try {
      const res = await getApi().request<LocationDto>(
        'PATCH',
        `/locations/${encodeURIComponent(id)}`,
        requestBody(input),
      );
      return mapLocation(res.data);
    } catch (err: unknown) {
      throw new Error(toUserMessage(err, SAVE_FALLBACK_AR));
    }
  }

  async deleteLocation(id: string): Promise<void> {
    try {
      await getApi().request<unknown>('DELETE', `/locations/${encodeURIComponent(id)}`);
    } catch (err: unknown) {
      throw new Error(toUserMessage(err, DELETE_FALLBACK_AR));
    }
  }

  async setPreferredLocationId(id: string | null): Promise<string | null> {
    try {
      const res = await getApi().request<CustomerProfileDto>('PATCH', CUSTOMER_PROFILE_PATH, {
        preferred_location_id: id,
      });
      return normalizeId(res.data.preferredLocationId);
    } catch (err: unknown) {
      throw new Error(toUserMessage(err, DEFAULT_FALLBACK_AR));
    }
  }
}
