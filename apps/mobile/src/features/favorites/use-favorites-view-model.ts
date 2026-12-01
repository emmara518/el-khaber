/**
 * View-model hook for the customer Favorites screen (docs/04_UI_UX.md §10).
 *
 * Owns the list lifecycle (loading → loaded | error, retry) and the
 * remove action: the row disappears IMMEDIATELY (the established
 * confirm-less delete pattern) and is rolled back honestly when the
 * server rejects — the error message renders in place, never silently.
 */

import { useCallback, useEffect, useState } from 'react';

import { toUserError, toUserMessage } from '../../lib/api-error';

import { ApiFavoritesDataSource } from './api-favorites-data-source';

import type { FavoriteItem, FavoritesDataSource } from './favorites-types';

export type FavoritesStatus = 'loading' | 'loaded' | 'error';

export interface FavoritesViewModel {
  status: FavoritesStatus;
  data: ReadonlyArray<FavoriteItem> | null;
  error: Error | null;
  /** Favorite id currently being removed (per-row feedback). */
  removingId: string | null;
  removeError: string | null;
  remove: (favoriteId: string) => void;
  clearRemoveError: () => void;
  retry: () => void;
}

export function useFavoritesViewModel(provided?: FavoritesDataSource): FavoritesViewModel {
  const [source] = useState(() => provided ?? new ApiFavoritesDataSource());
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<FavoritesStatus>('loading');
  const [data, setData] = useState<ReadonlyArray<FavoriteItem> | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setStatus('loading');
    setError(null);
    try {
      const items = await source.list();
      setData(items);
      setStatus('loaded');
    } catch (err) {
      setError(toUserError(err, 'تعذّر تحميل المفضلة. حاول مرة أخرى.'));
      setStatus('error');
    }
  }, [source]);

  useEffect(() => {
    void load();
  }, [load, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  /**
   * Optimistic remove: the row leaves the list at once; on failure the
   * row returns to its original position and the honest error message
   * is surfaced (no silent data loss).
   */
  const remove = useCallback(
    (favoriteId: string) => {
      if (removingId !== null) return;
      const previous = data;
      if (previous === null) return;
      setRemovingId(favoriteId);
      setRemoveError(null);
      setData((current) => (current ?? []).filter((row) => row.id !== favoriteId));
      void (async () => {
        try {
          await source.remove({ favoriteId });
          setStatus('loaded');
        } catch (err) {
          setData(previous);
          setRemoveError(toUserMessage(err, 'تعذر إزالة العنصر من المفضلة. حاول مرة أخرى.'));
        } finally {
          setRemovingId(null);
        }
      })();
    },
    [source, data, removingId],
  );

  const clearRemoveError = useCallback(() => setRemoveError(null), []);

  return {
    status,
    data,
    error,
    removingId,
    removeError,
    remove,
    clearRemoveError,
    retry,
  };
}
