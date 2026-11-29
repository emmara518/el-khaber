/**
 * View-model for the technician account surface: contact editing through
 * `PATCH /me` and password rotation through `POST /auth/change-password`.
 *
 * Shared `account-validation` helpers own normalization and validation
 * (Arabic-Indic digits, changed-channel detection, password policy). The
 * server stays authoritative: the saved account is rebuilt from the
 * response (including verification + pending-email state), and password
 * success is only reported after the API call resolves. The screen
 * performs the logout + login redirect after a successful rotation.
 */

import { useCallback, useEffect, useState } from 'react';

import { toUserError, toUserMessage } from '../../../lib/api-error';
import {
  hasAccountFieldErrors,
  normalizeEmail,
  normalizePhone,
  validateContactDraft,
  validatePasswordDraft,
} from '../../account/account-validation';

import { ApiTechnicianAccountDataSource } from './api-technician-account-data-source';

import type {
  AccountContactField,
  AccountPasswordField,
  AccountPasswordStatus,
  AccountSaveStatus,
  TechnicianAccount,
  TechnicianAccountDataSource,
} from './technician-account-types';

export type TechnicianAccountLoadStatus = 'loading' | 'loaded' | 'error';

export interface TechnicianAccountViewModel {
  loadStatus: TechnicianAccountLoadStatus;
  loadError: Error | null;
  reload: () => void;
  account: TechnicianAccount | null;

  phone: string;
  email: string;
  currentPassword: string;
  setPhone: (value: string) => void;
  setEmail: (value: string) => void;
  setCurrentPassword: (value: string) => void;
  contactErrors: Partial<Record<AccountContactField, string>>;
  contactDirty: boolean;
  contactStatus: AccountSaveStatus;
  contactError: string | null;
  saveContact: () => void;

  passwordCurrent: string;
  passwordNext: string;
  passwordConfirm: string;
  setPasswordCurrent: (value: string) => void;
  setPasswordNext: (value: string) => void;
  setPasswordConfirm: (value: string) => void;
  passwordErrors: Partial<Record<AccountPasswordField, string>>;
  passwordStatus: AccountPasswordStatus;
  passwordError: string | null;
  /** Resolves true only after the server accepted the rotation. */
  changePassword: () => Promise<boolean>;
}

export function useTechnicianAccountViewModel(
  sourceOverride?: TechnicianAccountDataSource,
): TechnicianAccountViewModel {
  const [defaultSource] = useState(() => new ApiTechnicianAccountDataSource());
  const source = sourceOverride ?? defaultSource;

  const [attempt, setAttempt] = useState(0);
  const [loadStatus, setLoadStatus] = useState<TechnicianAccountLoadStatus>('loading');
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [account, setAccount] = useState<TechnicianAccount | null>(null);

  const [phone, setPhoneState] = useState('');
  const [email, setEmailState] = useState('');
  const [currentPassword, setCurrentPasswordState] = useState('');
  const [contactErrors, setContactErrors] = useState<
    Partial<Record<AccountContactField, string>>
  >({});
  const [contactStatus, setContactStatus] = useState<AccountSaveStatus>('idle');
  const [contactError, setContactError] = useState<string | null>(null);

  const [passwordCurrent, setPasswordCurrentState] = useState('');
  const [passwordNext, setPasswordNextState] = useState('');
  const [passwordConfirm, setPasswordConfirmState] = useState('');
  const [passwordErrors, setPasswordErrors] = useState<
    Partial<Record<AccountPasswordField, string>>
  >({});
  const [passwordStatus, setPasswordStatus] = useState<AccountPasswordStatus>('idle');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadStatus('loading');
    setLoadError(null);
    source
      .getAccount()
      .then((data) => {
        if (cancelled) return;
        setAccount(data);
        setPhoneState(data.phone);
        setEmailState(data.email);
        setCurrentPasswordState('');
        setContactErrors({});
        setContactStatus('idle');
        setContactError(null);
        setLoadStatus('loaded');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadError(toUserError(err, 'تعذّر تحميل بيانات الحساب. حاول مرة أخرى.'));
        setLoadStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, source]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const setPhone = useCallback((value: string) => {
    setPhoneState(value);
    setContactErrors((prev) => ({ ...prev, phone: undefined, form: undefined }));
    setContactStatus((status) => (status === 'saving' ? status : 'idle'));
    setContactError(null);
  }, []);

  const setEmail = useCallback((value: string) => {
    setEmailState(value);
    setContactErrors((prev) => ({ ...prev, email: undefined, form: undefined }));
    setContactStatus((status) => (status === 'saving' ? status : 'idle'));
    setContactError(null);
  }, []);

  const setCurrentPassword = useCallback((value: string) => {
    setCurrentPasswordState(value);
    setContactErrors((prev) => ({ ...prev, currentPassword: undefined, form: undefined }));
    setContactStatus((status) => (status === 'saving' ? status : 'idle'));
    setContactError(null);
  }, []);

  const contactDirty =
    account !== null &&
    (normalizePhone(phone) !== normalizePhone(account.phone) ||
      normalizeEmail(email) !== normalizeEmail(account.email));

  const saveContact = useCallback(() => {
    if (account === null || contactStatus === 'saving') return;
    const validation = validateContactDraft(
      { phone, email, currentPassword },
      { phone: account.phone, email: account.email },
    );
    setContactErrors(validation.errors);
    if (hasAccountFieldErrors(validation.errors)) return;

    const update: { phone?: string; email?: string; currentPassword: string } = {
      currentPassword,
    };
    if (validation.phoneChanged) update.phone = validation.phone;
    if (validation.emailChanged) update.email = validation.email;
    if (update.phone === undefined && update.email === undefined) return;

    setContactStatus('saving');
    setContactError(null);
    void (async () => {
      try {
        const updated = await source.updateContact(update);
        setAccount(updated);
        setPhoneState(updated.phone);
        setEmailState(updated.email);
        setCurrentPasswordState('');
        setContactStatus('saved');
      } catch (err) {
        setContactError(toUserMessage(err, 'تعذّر حفظ بيانات الحساب. حاول مرة أخرى.'));
        setContactStatus('error');
      }
    })();
  }, [account, contactStatus, phone, email, currentPassword, source]);

  const setPasswordCurrent = useCallback((value: string) => {
    setPasswordCurrentState(value);
    setPasswordErrors((prev) => ({ ...prev, current: undefined }));
    setPasswordStatus((status) =>
      status === 'saving' || status === 'changed' ? status : 'idle',
    );
    setPasswordError(null);
  }, []);

  const setPasswordNext = useCallback((value: string) => {
    setPasswordNextState(value);
    setPasswordErrors((prev) => ({ ...prev, next: undefined }));
    setPasswordStatus((status) =>
      status === 'saving' || status === 'changed' ? status : 'idle',
    );
    setPasswordError(null);
  }, []);

  const setPasswordConfirm = useCallback((value: string) => {
    setPasswordConfirmState(value);
    setPasswordErrors((prev) => ({ ...prev, confirm: undefined }));
    setPasswordStatus((status) =>
      status === 'saving' || status === 'changed' ? status : 'idle',
    );
    setPasswordError(null);
  }, []);

  const changePassword = useCallback(async (): Promise<boolean> => {
    if (passwordStatus === 'saving' || passwordStatus === 'changed') return false;
    const errors = validatePasswordDraft({
      currentPassword: passwordCurrent,
      newPassword: passwordNext,
      confirmPassword: passwordConfirm,
    });
    setPasswordErrors(errors);
    if (hasAccountFieldErrors(errors)) return false;

    setPasswordStatus('saving');
    setPasswordError(null);
    try {
      await source.changePassword({
        currentPassword: passwordCurrent,
        newPassword: passwordNext,
      });
      setPasswordStatus('changed');
      return true;
    } catch (err) {
      setPasswordError(toUserMessage(err, 'تعذّر تغيير كلمة المرور. حاول مرة أخرى.'));
      setPasswordStatus('error');
      return false;
    }
  }, [passwordStatus, passwordCurrent, passwordNext, passwordConfirm, source]);

  return {
    loadStatus,
    loadError,
    reload,
    account,
    phone,
    email,
    currentPassword,
    setPhone,
    setEmail,
    setCurrentPassword,
    contactErrors,
    contactDirty,
    contactStatus,
    contactError,
    saveContact,
    passwordCurrent,
    passwordNext,
    passwordConfirm,
    setPasswordCurrent,
    setPasswordNext,
    setPasswordConfirm,
    passwordErrors,
    passwordStatus,
    passwordError,
    changePassword,
  };
}
