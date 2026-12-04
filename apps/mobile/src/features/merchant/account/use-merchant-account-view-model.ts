/**
 * View-model for the merchant account surface: load the shared account
 * record, save contact channels through PATCH /me, change the password
 * through POST /auth/change-password.
 *
 * On a successful contact update the auth store's user is refreshed with
 * the server response so every other surface (header, profile) shows the
 * real identity — never an optimistic local guess.
 */

import { useCallback, useEffect, useState } from 'react';

import { toUserMessage } from '../../../lib/api-error';
import { useAuthStore } from '../../../lib/auth-store';
import { normalizeEmail, normalizePhone } from '../../account/account-validation';

import { ApiMerchantAccountDataSource } from './api-merchant-account-data-source';

import type { MerchantAccountDataSource } from './api-merchant-account-data-source';
import type {
  MerchantAccountContactDraft,
  MerchantPasswordDraft,
} from './merchant-account-types';
import type { AccountPasswordStatus, AccountSaveStatus } from '../../account/account-validation';
import type { AuthUserDto } from '@khabir/shared-types';

export type MerchantAccountLoadStatus = 'loading' | 'loaded' | 'error';
export type MerchantAccountSaveStatus = AccountSaveStatus;
export type MerchantPasswordStatus = AccountPasswordStatus;

export interface MerchantAccountViewModel {
  loadStatus: MerchantAccountLoadStatus;
  loadError: Error | null;
  reload: () => void;
  account: AuthUserDto | null;
  contactSaveStatus: MerchantAccountSaveStatus;
  contactSaveError: string | null;
  saveContact: (draft: MerchantAccountContactDraft) => void;
  resetContactSaveStatus: () => void;
  passwordStatus: MerchantPasswordStatus;
  passwordError: string | null;
  changePassword: (draft: MerchantPasswordDraft) => void;
  resetPasswordStatus: () => void;
}

export function useMerchantAccountViewModel(
  source: MerchantAccountDataSource = new ApiMerchantAccountDataSource(),
): MerchantAccountViewModel {
  const [stableSource] = useState(() => source);
  const [attempt, setAttempt] = useState(0);
  const [loadStatus, setLoadStatus] = useState<MerchantAccountLoadStatus>('loading');
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [account, setAccount] = useState<AuthUserDto | null>(null);
  const [contactSaveStatus, setContactSaveStatus] =
    useState<MerchantAccountSaveStatus>('idle');
  const [contactSaveError, setContactSaveError] = useState<string | null>(null);
  const [passwordStatus, setPasswordStatus] = useState<MerchantPasswordStatus>('idle');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadStatus('loading');
    setLoadError(null);
    stableSource
      .getAccount()
      .then((user) => {
        if (cancelled) return;
        setAccount(user);
        setContactSaveStatus('idle');
        setContactSaveError(null);
        setPasswordStatus('idle');
        setPasswordError(null);
        setLoadStatus('loaded');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err : new Error(String(err)));
        setLoadStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [stableSource, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const saveContact = useCallback(
    (draft: MerchantAccountContactDraft) => {
      if (account === null || contactSaveStatus === 'saving') return;
      const phone = normalizePhone(draft.phoneAr);
      const email = normalizeEmail(draft.emailAr);
      const phoneChanged = phone !== normalizePhone(account.phone ?? '');
      const emailChanged = email !== normalizeEmail(account.email ?? '');
      if (!phoneChanged && !emailChanged) return;

      setContactSaveStatus('saving');
      setContactSaveError(null);
      void (async () => {
        try {
          const updated = await stableSource.updateContact({
            phone: phoneChanged ? phone : undefined,
            email: emailChanged ? email : undefined,
            currentPassword: draft.currentPassword,
          });
          setAccount(updated);
          useAuthStore.setState({ user: updated });
          setContactSaveStatus('saved');
        } catch (err: unknown) {
          setContactSaveError(toUserMessage(err, 'تعذّر حفظ بيانات الحساب'));
          setContactSaveStatus('error');
        }
      })();
    },
    [account, contactSaveStatus, stableSource],
  );

  const resetContactSaveStatus = useCallback(() => {
    setContactSaveStatus('idle');
    setContactSaveError(null);
  }, []);

  const resetPasswordStatus = useCallback(() => {
    setPasswordStatus('idle');
    setPasswordError(null);
  }, []);

  const changePassword = useCallback(
    (draft: MerchantPasswordDraft) => {
      if (passwordStatus === 'saving' || passwordStatus === 'changed') return;
      setPasswordStatus('saving');
      setPasswordError(null);
      void (async () => {
        try {
          await stableSource.changePassword({
            currentPassword: draft.currentPassword,
            newPassword: draft.newPassword,
          });
          setPasswordStatus('changed');
        } catch (err: unknown) {
          setPasswordError(toUserMessage(err, 'تعذّر تغيير كلمة المرور'));
          setPasswordStatus('error');
        }
      })();
    },
    [passwordStatus, stableSource],
  );

  return {
    loadStatus,
    loadError,
    reload,
    account,
    contactSaveStatus,
    contactSaveError,
    saveContact,
    resetContactSaveStatus,
    passwordStatus,
    passwordError,
    changePassword,
    resetPasswordStatus,
  };
}
