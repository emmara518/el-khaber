/**
 * Favorites adapter tests (docs/07_API.md §13): the real API data source
 * maps the backend favorite contract to the display model and issues the
 * documented technician-XOR-merchant requests — no mocks beyond the
 * transport, no invented fields.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }));
vi.mock('../../lib/api-client', () => ({
  getApi: () => ({ request: requestMock }),
}));

import { ApiFavoritesDataSource, mapFavoriteItem } from './api-favorites-data-source';

import type { FavoriteSummaryDto } from './favorites.dto';

const META = { page: 1, limit: 100, total: 2, totalPages: 1, hasNext: false };

function technicianSummary(): FavoriteSummaryDto {
  return {
    id: 'fav-1',
    kind: 'technician',
    createdAt: '2026-11-30T10:00:00.000Z',
    technician: {
      id: 'tech-1',
      displayName: 'فني الغسالات',
      avatarUrl: 'https://cdn.example.com/tech.png',
      servicesAr: ['صيانة غسالات', 'صيانة ثلاجات'],
      ratingAverage: 4.5,
      ratingCount: 12,
    },
    merchant: null,
  };
}

function merchantSummary(): FavoriteSummaryDto {
  return {
    id: 'fav-2',
    kind: 'merchant',
    createdAt: '2026-11-29T10:00:00.000Z',
    technician: null,
    merchant: {
      id: 'merchant-1',
      businessName: 'متجر الخبير',
      logoUrl: 'https://cdn.example.com/store.png',
    },
  };
}

beforeEach(() => {
  requestMock.mockReset();
});

describe('ApiFavoritesDataSource.list', () => {
  it('drains the paginated list and maps technician rows', async () => {
    requestMock.mockResolvedValueOnce({
      data: [technicianSummary(), merchantSummary()],
      meta: META,
    });
    const items = await new ApiFavoritesDataSource().list();
    expect(items).toHaveLength(2);
    const [tech, store] = items;
    expect(tech?.kind).toBe('technician');
    expect(tech?.technicianId).toBe('tech-1');
    expect(tech?.merchantId).toBeNull();
    expect(tech?.titleAr).toBe('فني الغسالات');
    expect(tech?.subtitleAr).toBe('صيانة غسالات · صيانة ثلاجات');
    expect(tech?.rating).toBe(4.5);
    expect(tech?.verified).toBe(true);
    expect(store?.kind).toBe('merchant');
    expect(store?.merchantId).toBe('merchant-1');
    expect(store?.technicianId).toBeNull();
    expect(store?.titleAr).toBe('متجر الخبير');
    expect(store?.imageUrl).toBe('https://cdn.example.com/store.png');
    const [method, path] = requestMock.mock.calls[0] as [string, string];
    expect(method).toBe('GET');
    expect(path).toBe('/favorites?page=1&limit=100');
  });

  it('requests the next page while the server reports hasNext', async () => {
    requestMock
      .mockResolvedValueOnce({
        data: [technicianSummary()],
        meta: { page: 1, limit: 100, total: 101, totalPages: 2, hasNext: true },
      })
      .mockResolvedValueOnce({
        data: [merchantSummary()],
        meta: { page: 2, limit: 100, total: 101, totalPages: 2, hasNext: false },
      });
    const items = await new ApiFavoritesDataSource().list();
    expect(items).toHaveLength(2);
    expect(requestMock.mock.calls).toHaveLength(2);
    expect((requestMock.mock.calls[1] as unknown[])[1]).toBe('/favorites?page=2&limit=100');
  });
});

describe('ApiFavoritesDataSource.findFavoriteFor', () => {
  it('returns the matching favorite for a technician id', async () => {
    requestMock.mockResolvedValueOnce({
      data: [technicianSummary(), merchantSummary()],
      meta: META,
    });
    const found = await new ApiFavoritesDataSource().findFavoriteFor({ technicianId: 'tech-1' });
    expect(found?.id).toBe('fav-1');
  });

  it('returns the matching favorite for a merchant id', async () => {
    requestMock.mockResolvedValueOnce({ data: [technicianSummary(), merchantSummary()], meta: META });
    const found = await new ApiFavoritesDataSource().findFavoriteFor({ merchantId: 'merchant-1' });
    expect(found?.id).toBe('fav-2');
  });

  it('returns null when the target is not in the caller favorites', async () => {
    requestMock.mockResolvedValueOnce({ data: [technicianSummary()], meta: META });
    const found = await new ApiFavoritesDataSource().findFavoriteFor({ merchantId: 'other' });
    expect(found).toBeNull();
  });
});

describe('ApiFavoritesDataSource mutations (docs/07 §13)', () => {
  it('adds a technician with exactly the documented body', async () => {
    requestMock.mockResolvedValueOnce({ data: technicianSummary() });
    const item = await new ApiFavoritesDataSource().addTechnician({ technicianId: 'tech-1' });
    expect(item.technicianId).toBe('tech-1');
    const [method, path, body] = requestMock.mock.calls[0] as [
      string,
      string,
      Record<string, unknown>,
    ];
    expect(method).toBe('POST');
    expect(path).toBe('/favorites');
    expect(body).toEqual({ technician_id: 'tech-1' });
    expect(body).not.toHaveProperty('merchant_id');
  });

  it('adds a merchant with exactly the documented body', async () => {
    requestMock.mockResolvedValueOnce({ data: merchantSummary() });
    const item = await new ApiFavoritesDataSource().addMerchant({ merchantId: 'merchant-1' });
    expect(item.merchantId).toBe('merchant-1');
    const [method, , body] = requestMock.mock.calls[0] as [
      string,
      string,
      Record<string, unknown>,
    ];
    expect(method).toBe('POST');
    expect(body).toEqual({ merchant_id: 'merchant-1' });
    expect(body).not.toHaveProperty('technician_id');
  });

  it('removes by favorite id over the documented route', async () => {
    requestMock.mockResolvedValueOnce({ data: undefined });
    await new ApiFavoritesDataSource().remove({ favoriteId: 'fav-1' });
    const [method] = requestMock.mock.calls[0] as [string, string];
    expect(method).toBe('DELETE');
    expect(requestMock.mock.calls[0]?.[1]).toBe('/favorites/fav-1');
  });

  it('encodes favorite ids in the remove path', async () => {
    requestMock.mockResolvedValueOnce({ data: undefined });
    await new ApiFavoritesDataSource().remove({ favoriteId: 'a b/c' });
    expect(requestMock.mock.calls[0]?.[1]).toBe('/favorites/a%20b%2Fc');
  });
});

describe('mapFavoriteItem display mapping', () => {
  it('falls back honestly when the server name is null', () => {
    const item = mapFavoriteItem({
      id: 'fav-3',
      kind: 'technician',
      createdAt: '2026-11-30T10:00:00.000Z',
      technician: {
        id: 'tech-9',
        displayName: null,
        avatarUrl: null,
        servicesAr: [],
        ratingAverage: null,
        ratingCount: 0,
      },
      merchant: null,
    });
    expect(item.titleAr).toBe('فني معتمد');
    expect(item.imageUrl).toBeNull();
    expect(item.rating).toBeNull();
    expect(item.reviewCount).toBe(0);
  });

  it('maps the saved date to an Arabic display label', () => {
    const item = mapFavoriteItem(technicianSummary());
    expect(item.savedLabelAr.length).toBeGreaterThan(0);
  });
});
