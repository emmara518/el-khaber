/**
 * View-model for the customer Locations screen.
 *
 * Owns the server-truth list + preferred-location preference, the add/edit
 * draft, the delete confirmation flow, and the Arabic error surface. The
 * screen stays presentation-only; no mock data is ever injected here.
 */

import { useCallback, useEffect, useState } from 'react';

import { toUserError, toUserMessage } from '../../lib/api-error';

import { ApiLocationsDataSource } from './api-locations-data-source';

import { useAuthStore } from '../../lib/auth-store';
import {
  EMPTY_LOCATION_DRAFT,
  toCreateLocationInput,
  toUpdateLocationInput,
  validateLocationDraft,
  type LocationDraft,
  type LocationDraftErrors,
  type LocationDraftField,
} from './location-validation';

import type { CustomerLocation, LocationsDataSource } from './location-types';

export type LocationsStatus = 'loading' | 'loaded' | 'error';

export type LocationFormMode = 'create' | 'edit';

export interface LocationFormState {
  readonly mode: LocationFormMode;
  readonly locationId: string | null;
  readonly draft: LocationDraft;
  readonly errors: LocationDraftErrors;
  readonly saving: boolean;
  readonly saveError: string | null;
}

export interface LocationsViewModel {
  status: LocationsStatus;
  locations: ReadonlyArray<CustomerLocation>;
  preferredLocationId: string | null;
  error: Error | null;
  retry: () => void;
  refresh: () => void;
  form: LocationFormState | null;
  openCreateForm: () => void;
  openEditForm: (location: CustomerLocation) => void;
  closeForm: () => void;
  updateDraftField: (field: LocationDraftField, value: string) => void;
  saveForm: () => void;
  pendingDelete: CustomerLocation | null;
  deleteBusy: boolean;
  deleteError: string | null;
  requestDelete: (location: CustomerLocation) => void;
  cancelDelete: () => void;
  confirmDelete: () => void;
  defaultBusy: boolean;
  defaultBusyId: string | null;
  defaultError: string | null;
  setDefault: (locationId: string) => void;
  clearDefault: (locationId: string) => void;
}

const LOAD_FALLBACK_AR = 'تعذر تحميل المواقع. تحقق من اتصالك وحاول مرة أخرى.';
const PROFILE_FALLBACK_AR = 'تعذر تحميل الموقع الافتراضي. حاول مرة أخرى.';
const SAVE_FALLBACK_AR = 'تعذر حفظ الموقع. حاول مرة أخرى.';
const DELETE_FALLBACK_AR = 'تعذر حذف الموقع. حاول مرة أخرى.';
const DEFAULT_FALLBACK_AR = 'تعذر تحديث الموقع الافتراضي. حاول مرة أخرى.';

export function useLocationsViewModel(sourceOverride?: LocationsDataSource): LocationsViewModel {
  const [source] = useState<LocationsDataSource>(
    () => sourceOverride ?? new ApiLocationsDataSource(),
  );
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<LocationsStatus>('loading');
  const [locations, setLocations] = useState<ReadonlyArray<CustomerLocation>>([]);
  const [preferredLocationId, setPreferredLocationId] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [form, setForm] = useState<LocationFormState | null>(null);
  const [pendingDelete, setPendingDelete] = useState<CustomerLocation | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [defaultBusy, setDefaultBusy] = useState(false);
  const [defaultBusyId, setDefaultBusyId] = useState<string | null>(null);
  const [defaultError, setDefaultError] = useState<string | null>(null);
  // F-3: the screen can mount while the auth session is still being
  // restored (cold deep link) or right after a session loss. Firing the
  // list then produces a guaranteed 401 (and a doomed refresh) — wait
  // for the authenticated state instead.
  const authStatus = useAuthStore((s) => s.status);

  const load = useCallback(
    async (silent: boolean): Promise<void> => {
      if (!silent) {
        setStatus('loading');
        setError(null);
        setDefaultError(null);
      }
      const [listResult, preferredResult] = await Promise.allSettled([
        source.listLocations(),
        source.getPreferredLocationId(),
      ]);
      if (listResult.status === 'rejected') {
        if (silent) return;
        setError(toUserError(listResult.reason, LOAD_FALLBACK_AR));
        setStatus('error');
        return;
      }
      setLocations(listResult.value);
      if (preferredResult.status === 'fulfilled') {
        setPreferredLocationId(preferredResult.value);
        setDefaultError(null);
      } else if (!silent) {
        // A background refresh must never erase a previously confirmed
        // preference: keep the known-good default and surface the failure
        // only on an explicit (non-silent) load.
        setPreferredLocationId(null);
        setDefaultError(toUserMessage(preferredResult.reason, PROFILE_FALLBACK_AR));
      }
      setStatus('loaded');
    },
    [source],
  );

  useEffect(() => {
    if (authStatus !== 'authenticated') return;
    void load(false);
  }, [attempt, authStatus, load]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const refresh = useCallback(() => {
    void load(true);
  }, [load]);

  const openCreateForm = useCallback(() => {
    setForm({
      mode: 'create',
      locationId: null,
      draft: EMPTY_LOCATION_DRAFT,
      errors: {},
      saving: false,
      saveError: null,
    });
  }, []);

  const openEditForm = useCallback((location: CustomerLocation) => {
    setForm({
      mode: 'edit',
      locationId: location.id,
      draft: {
        label: location.label,
        addressText: location.addressText ?? '',
        city: location.city ?? '',
        region: location.region ?? '',
      },
      errors: {},
      saving: false,
      saveError: null,
    });
  }, []);

  const closeForm = useCallback(() => {
    setForm((current) => (current === null || current.saving ? current : null));
  }, []);

  const updateDraftField = useCallback((field: LocationDraftField, value: string) => {
    setForm((current) => {
      if (current === null || current.saving) return current;
      const errors = { ...current.errors };
      delete errors[field];
      return {
        ...current,
        draft: { ...current.draft, [field]: value },
        errors,
        saveError: null,
      };
    });
  }, []);

  const saveForm = useCallback(() => {
    if (form === null || form.saving) return;
    const errors = validateLocationDraft(form.draft);
    if (Object.keys(errors).length > 0) {
      setForm({ ...form, errors });
      return;
    }
    const { mode, locationId, draft } = form;
    if (mode === 'edit' && locationId === null) return;

    setForm({ ...form, saving: true, errors: {}, saveError: null });
    void (async () => {
      try {
        if (mode === 'create') {
          const created = await source.createLocation(toCreateLocationInput(draft));
          setLocations((current) => [...current, created]);
        } else if (locationId !== null) {
          const updated = await source.updateLocation(
            locationId,
            toUpdateLocationInput(draft),
          );
          setLocations((current) =>
            current.map((item) => (item.id === updated.id ? updated : item)),
          );
        }
        setForm(null);
      } catch (err: unknown) {
        setForm((current) =>
          current === null
            ? current
            : { ...current, saving: false, saveError: toUserMessage(err, SAVE_FALLBACK_AR) },
        );
      }
    })();
  }, [form, source]);

  const requestDelete = useCallback((location: CustomerLocation) => {
    setPendingDelete(location);
    setDeleteError(null);
  }, []);

  const cancelDelete = useCallback(() => {
    if (deleteBusy) return;
    setPendingDelete(null);
    setDeleteError(null);
  }, [deleteBusy]);

  const confirmDelete = useCallback(() => {
    if (pendingDelete === null || deleteBusy) return;
    const target = pendingDelete;
    setDeleteBusy(true);
    setDeleteError(null);
    void (async () => {
      try {
        await source.deleteLocation(target.id);
        setLocations((current) => current.filter((item) => item.id !== target.id));
        setPreferredLocationId((current) => (current === target.id ? null : current));
        setPendingDelete(null);
      } catch (err: unknown) {
        setDeleteError(toUserMessage(err, DELETE_FALLBACK_AR));
      } finally {
        setDeleteBusy(false);
      }
    })();
  }, [pendingDelete, deleteBusy, source]);

  const applyPreferredLocation = useCallback(
    (nextId: string | null, busyId: string) => {
      if (defaultBusy) return;
      setDefaultBusy(true);
      setDefaultBusyId(busyId);
      setDefaultError(null);
      void (async () => {
        try {
          const confirmed = await source.setPreferredLocationId(nextId);
          setPreferredLocationId(confirmed);
        } catch (err: unknown) {
          setDefaultError(toUserMessage(err, DEFAULT_FALLBACK_AR));
        } finally {
          setDefaultBusy(false);
          setDefaultBusyId(null);
        }
      })();
    },
    [defaultBusy, source],
  );

  const setDefault = useCallback(
    (locationId: string) => applyPreferredLocation(locationId, locationId),
    [applyPreferredLocation],
  );

  const clearDefault = useCallback(
    (locationId: string) => applyPreferredLocation(null, locationId),
    [applyPreferredLocation],
  );

  const effectivePreferredId =
    preferredLocationId !== null &&
    locations.some((location) => location.id === preferredLocationId)
      ? preferredLocationId
      : null;

  return {
    status,
    locations,
    preferredLocationId: effectivePreferredId,
    error,
    retry,
    refresh,
    form,
    openCreateForm,
    openEditForm,
    closeForm,
    updateDraftField,
    saveForm,
    pendingDelete,
    deleteBusy,
    deleteError,
    requestDelete,
    cancelDelete,
    confirmDelete,
    defaultBusy,
    defaultBusyId,
    defaultError,
    setDefault,
    clearDefault,
  };
}
