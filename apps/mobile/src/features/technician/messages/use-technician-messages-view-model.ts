/**
 * View-model hook for the Technician Messages screen (T-G).
 * Data lifecycle only (loading / loaded / error + retry).
 */

import { useCallback, useEffect, useState } from 'react';

import { toUserError } from '../../../lib/api-error';

import { ApiTechnicianMessagesDataSource } from './api-technician-messages-data-source';

import type {
  TechnicianMessagesDataSource,
  TechnicianMessagesViewModel,
} from './technician-messages-types';

export type TechnicianMessagesStatus = 'loading' | 'loaded' | 'error';

export interface TechnicianMessagesState {
  status: TechnicianMessagesStatus;
  data: TechnicianMessagesViewModel | null;
  error: Error | null;
  retry: () => void;
  /**
   * Silent re-read (WP-Inbox): refreshes the list without flashing the
   * loading state when data is already shown — used after closing the
   * chat dialog so read badges settle from server truth.
   */
  refresh: () => void;
}

export function useTechnicianMessagesViewModel(
  provided?: TechnicianMessagesDataSource,
): TechnicianMessagesState {
  const [source] = useState(() => provided ?? new ApiTechnicianMessagesDataSource());
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Omit<TechnicianMessagesState, 'retry' | 'refresh'>>({
    status: 'loading',
    data: null,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading', data: null, error: null });
    source
      .getConversations({ role: 'technician' })
      .then((data) => {
        if (cancelled) return;
        setState({ status: 'loaded', data, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState({
          status: 'error',
          data: null,
          error: toUserError(err, 'تعذّر تحميل المحادثات. حاول مرة أخرى.'),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [source, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const refresh = useCallback(() => {
    void source
      .getConversations({ role: 'technician' })
      .then((data) => {
        setState({ status: 'loaded', data, error: null });
      })
      .catch(() => {
        // Silent refresh must never blank a visible list; the next
        // explicit retry surfaces failures.
      });
  }, [source]);

  return { ...state, retry, refresh };
}
