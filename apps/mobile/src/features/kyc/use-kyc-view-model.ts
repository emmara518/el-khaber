/**
 * View-model for the shared KYC surface (technician / merchant).
 *
 * Server truth wins: `GET /kyc/status` is re-read after every mutation
 * (draft creation, document confirm, submit). Local state only tracks
 * the picked image and the in-flight stage so the UI can show honest
 * progress — a successful request never renders as a confirmed document
 * before the server agrees.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { toUserError, toUserMessage } from '../../lib/api-error';

import { ApiKycDataSource, type KycDataSource } from './api-kyc-data-source';
import { pickKycImageFromLibrary, takeKycImageWithCamera } from './kyc-photo-picker';
import {
  KYC_DOCUMENT_TYPES,
  KYC_UNSUPPORTED_IMAGE_AR,
  kycPhotoSizeErrorAr,
  normalizeKycMime,
  type KycDocumentType,
  type KycPickedImage,
  type KycStatusSnapshot,
  type KycUploadGrant,
} from './kyc-types';

export type KycLoadStatus = 'loading' | 'loaded' | 'error';
export type KycDraftStatus = 'idle' | 'creating' | 'error';
export type KycSubmitStatus = 'idle' | 'submitting' | 'success' | 'error';
export type KycDocPhase =
  | 'idle'
  | 'picking'
  | 'ready'
  | 'uploading'
  | 'confirming'
  | 'error';

export type KycDocumentSource = 'camera' | 'library';

export interface KycDocUiState {
  readonly phase: KycDocPhase;
  readonly photo: KycPickedImage | null;
  readonly error: string | null;
  /** Reused on retry so a transient PUT failure does not orphan the key. */
  readonly grant: KycUploadGrant | null;
}

export interface KycViewState {
  readonly loadStatus: KycLoadStatus;
  readonly snapshot: KycStatusSnapshot | null;
  readonly loadError: Error | null;
  readonly draftStatus: KycDraftStatus;
  readonly draftError: string | null;
  readonly submitStatus: KycSubmitStatus;
  readonly submitError: string | null;
  readonly docs: Record<KycDocumentType, KycDocUiState>;
  /** Any upload / confirm / submit / draft creation is running. */
  readonly busy: boolean;
  /** Picked images that have not been confirmed by the server yet. */
  readonly pendingUploads: boolean;
  readonly editable: boolean;
  readonly reload: () => void;
  readonly startDraft: () => void;
  readonly pickDocument: (type: KycDocumentType, source: KycDocumentSource) => void;
  readonly clearPicked: (type: KycDocumentType) => void;
  readonly uploadDocument: (type: KycDocumentType) => void;
  readonly submit: () => void;
}

function emptyDocState(): KycDocUiState {
  return { phase: 'idle', photo: null, error: null, grant: null };
}

function initialDocStates(): Record<KycDocumentType, KycDocUiState> {
  return {
    national_id_front: emptyDocState(),
    national_id_back: emptyDocState(),
    selfie: emptyDocState(),
    commercial_register: emptyDocState(),
  };
}

const CREATE_DRAFT_FALLBACK_AR = 'تعذر بدء التحقق. تحقق من الاتصال وحاول مجددًا';
const UPLOAD_FALLBACK_AR = 'تعذر رفع المستند. حاول مجددًا';
const SUBMIT_FALLBACK_AR = 'تعذر إرسال المستندات للمراجعة. حاول مجددًا';

export function useKycViewModel(
  source?: KycDataSource,
): KycViewState {
  const [dataSource] = useState<KycDataSource>(() => source ?? new ApiKycDataSource());
  const [attempt, setAttempt] = useState(0);
  const [loadStatus, setLoadStatus] = useState<KycLoadStatus>('loading');
  const [snapshot, setSnapshot] = useState<KycStatusSnapshot | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [draftStatus, setDraftStatus] = useState<KycDraftStatus>('idle');
  const [draftError, setDraftError] = useState<string | null>(null);
  const [submitStatus, setSubmitStatus] = useState<KycSubmitStatus>('idle');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [docs, setDocs] = useState<Record<KycDocumentType, KycDocUiState>>(initialDocStates);

  // Synchronous mutation lock: state-only guards can be bypassed by two
  // taps landing before React re-renders. Released in every `finally`.
  const actionLock = useRef(false);
  const acquireAction = useCallback((): boolean => {
    if (actionLock.current) return false;
    actionLock.current = true;
    return true;
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadStatus('loading');
    setLoadError(null);
    void dataSource
      .getStatus()
      .then((next) => {
        if (cancelled) return;
        setSnapshot(next);
        setLoadStatus('loaded');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadError(
          toUserError(err, 'تعذر تحميل حالة التحقق. تحقق من الاتصال وحاول مجددًا'),
        );
        setLoadStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [dataSource, attempt]);

  const refreshTruth = useCallback(async (): Promise<KycStatusSnapshot> => {
    const next = await dataSource.getStatus();
    setSnapshot(next);
    setLoadError(null);
    setLoadStatus('loaded');
    return next;
  }, [dataSource]);

  const patchDoc = useCallback((type: KycDocumentType, patch: Partial<KycDocUiState>) => {
    setDocs((previous) => ({
      ...previous,
      [type]: { ...previous[type], ...patch },
    }));
  }, []);

  const submission = snapshot?.submission ?? null;
  const editable = submission?.status === 'draft';
  const pendingUploads = useMemo(
    () => KYC_DOCUMENT_TYPES.some((type) => docs[type].photo !== null),
    [docs],
  );
  const docsWorking = KYC_DOCUMENT_TYPES.some(
    (type) => docs[type].phase === 'uploading' || docs[type].phase === 'confirming',
  );
  const docsPicking = KYC_DOCUMENT_TYPES.some((type) => docs[type].phase === 'picking');
  const busy =
    docsWorking || docsPicking || draftStatus === 'creating' || submitStatus === 'submitting';

  const reload = useCallback(() => {
    setAttempt((current) => current + 1);
  }, []);

  const startDraft = useCallback(() => {
    if (draftStatus === 'creating') return;
    const active = snapshot?.submission ?? null;
    if (active !== null && active.status !== 'rejected') return;
    if (!acquireAction()) return;
    setDraftStatus('creating');
    setDraftError(null);
    setSubmitStatus('idle');
    setSubmitError(null);
    void (async () => {
      try {
        await dataSource.createOrReuseDraft();
        await refreshTruth();
        setDocs(initialDocStates());
        setDraftStatus('idle');
      } catch (err: unknown) {
        setDraftError(toUserMessage(err, CREATE_DRAFT_FALLBACK_AR));
        setDraftStatus('error');
      } finally {
        actionLock.current = false;
      }
    })();
  }, [acquireAction, dataSource, refreshTruth, draftStatus, snapshot]);

  const pickDocument = useCallback(
    (type: KycDocumentType, from: KycDocumentSource) => {
      if (busy) return;
      if (snapshot?.submission?.status !== 'draft') return;
      if (!acquireAction()) return;
      patchDoc(type, { phase: 'picking', error: null });
      void (async () => {
        try {
          const result =
            from === 'camera'
              ? await takeKycImageWithCamera()
              : await pickKycImageFromLibrary();
          if (result.outcome === 'cancelled') {
            patchDoc(type, { phase: 'idle' });
            return;
          }
          if (result.outcome === 'denied') {
            patchDoc(type, { phase: 'error', error: result.messageAr });
            return;
          }
          const mimeType = normalizeKycMime(result.photo.mimeType);
          if (mimeType === null) {
            patchDoc(type, { phase: 'error', error: KYC_UNSUPPORTED_IMAGE_AR });
            return;
          }
          const sizeError = kycPhotoSizeErrorAr(result.photo.sizeBytes);
          if (sizeError !== null) {
            patchDoc(type, { phase: 'error', error: sizeError });
            return;
          }
          patchDoc(type, {
            phase: 'ready',
            photo: { ...result.photo, mimeType },
            error: null,
            grant: null,
          });
        } catch (err: unknown) {
          patchDoc(type, {
            phase: 'error',
            error: toUserMessage(err, 'تعذر فتح الصور. حاول مجددًا'),
          });
        } finally {
          actionLock.current = false;
        }
      })();
    },
    [acquireAction, busy, patchDoc, snapshot],
  );

  const clearPicked = useCallback(
    (type: KycDocumentType) => {
      const doc = docs[type];
      if (doc.phase === 'uploading' || doc.phase === 'confirming') return;
      patchDoc(type, emptyDocState());
    },
    [docs, patchDoc],
  );

  const uploadDocument = useCallback(
    (type: KycDocumentType) => {
      const doc = docs[type];
      if (doc.photo === null) return;
      if (doc.phase === 'uploading' || doc.phase === 'confirming') return;
      const active = snapshot?.submission ?? null;
      if (active === null || active.status !== 'draft') {
        patchDoc(type, { phase: 'error', error: 'ابدأ التحقق أولًا ثم أعد المحاولة.' });
        return;
      }
      const photo = doc.photo;
      const existingGrant = doc.grant;
      if (!acquireAction()) return;
      patchDoc(type, { phase: 'uploading', error: null });
      void (async () => {
        try {
          const mimeType = normalizeKycMime(photo.mimeType);
          if (mimeType === null) {
            throw new Error(KYC_UNSUPPORTED_IMAGE_AR);
          }
          const grant =
            existingGrant ??
            (await dataSource.requestUploadUrl({
              submissionId: active.id,
              type,
              mimeType,
            }));
          if (existingGrant === null) {
            patchDoc(type, { grant });
          }
          await dataSource.putDocumentBytes({ grant, photo });
          patchDoc(type, { phase: 'confirming' });
          await dataSource.confirmDocument({
            submissionId: active.id,
            type,
            storageKey: grant.storageKey,
          });
          await refreshTruth();
          patchDoc(type, emptyDocState());
        } catch (err: unknown) {
          const message = toUserMessage(err, UPLOAD_FALLBACK_AR);
          // A failed attempt may have consumed/expired the grant; the next
          // retry requests a fresh URL instead of failing on a stale one.
          patchDoc(type, { phase: 'error', error: message, grant: null });
        } finally {
          actionLock.current = false;
        }
      })();
    },
    [acquireAction, dataSource, docs, patchDoc, refreshTruth, snapshot],
  );

  const submit = useCallback(() => {
    const active = snapshot?.submission ?? null;
    if (active === null || active.status !== 'draft') return;
    if (submitStatus === 'submitting') return;
    if ((snapshot?.requiredDocuments.length ?? 0) === 0) return;
    if ((snapshot?.missingDocuments.length ?? 0) > 0) return;
    if (pendingUploads) return;
    if (!acquireAction()) return;
    setSubmitStatus('submitting');
    setSubmitError(null);
    void (async () => {
      let submitted = false;
      try {
        await dataSource.submitSubmission({ submissionId: active.id });
        submitted = true;
        const truth = await refreshTruth();
        if (truth.submission?.status === 'pending' || truth.submission?.status === 'approved') {
          setDocs(initialDocStates());
          setSubmitStatus('success');
        } else {
          setSubmitError('لم تُحدَّث حالة الطلب كما هو متوقع. حدّث الصفحة وحاول مجددًا.');
          setSubmitStatus('error');
        }
      } catch (err: unknown) {
        setSubmitError(
          submitted
            ? 'تم إرسال الطلب، لكن تعذر تحديث حالته. حدّث الصفحة للتحقق من النتيجة.'
            : toUserMessage(err, SUBMIT_FALLBACK_AR),
        );
        setSubmitStatus('error');
      } finally {
        actionLock.current = false;
      }
    })();
  }, [acquireAction, dataSource, pendingUploads, refreshTruth, snapshot, submitStatus]);

  return {
    loadStatus,
    snapshot,
    loadError,
    draftStatus,
    draftError,
    submitStatus,
    submitError,
    docs,
    busy,
    pendingUploads,
    editable,
    reload,
    startDraft,
    pickDocument,
    clearPicked,
    uploadDocument,
    submit,
  };
}
