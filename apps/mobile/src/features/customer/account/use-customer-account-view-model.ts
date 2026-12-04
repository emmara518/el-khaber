/**
 * View-model for the customer account surface.
 *
 * Three independent flows share one loaded snapshot:
 * - personal data → `PATCH /customer/profile`,
 * - contact data → `PATCH /me` (current password required on change),
 * - security → `POST /auth/change-password`.
 *
 * Validation is delegated to the shared `account-validation` helpers. The
 * server stays authoritative: drafts are rebuilt from every successful
 * response, and password success is reported only after the API resolves.
 * The screen performs logout + login redirect after a successful rotation.
 */

import { useCallback, useEffect, useState } from 'react';

import { toUserError, toUserMessage } from '../../../lib/api-error';
import {
  hasAccountFieldErrors,
  normalizeEmail,
  normalizePhone,
  validateContactDraft,
  validateNameDraft,
  validatePasswordDraft,
  type AccountContactField,
  type AccountNameFieldErrors,
  type AccountPasswordField,
  type AccountSaveStatus,
  type AccountPasswordStatus,
} from '../../account/account-validation';

import { ApiCustomerAccountDataSource } from './api-customer-account-data-source';

import type {
  CustomerAccountContact,
  CustomerAccountDataSource,
  CustomerAccountSnapshot,
} from './customer-account-types';

export type CustomerAccountLoadStatus = 'loading' | 'loaded' | 'error';

export interface CustomerAccountViewModel {
  loadStatus: CustomerAccountLoadStatus;
  loadError: Error | null;
  reload: () => void;
  account: CustomerAccountSnapshot | null;

  firstName: string;
  lastName: string;
  setFirstName: (value: string) => void;
  setLastName: (value: string) => void;
  nameErrors: AccountNameFieldErrors;
  nameDirty: boolean;
  nameStatus: AccountSaveStatus;
  nameError: string | null;
  saveName: () => void;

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

export function useCustomerAccountViewModel(
  sourceOverride?: CustomerAccountDataSource,
): CustomerAccountViewModel {
  const [defaultSource] = useState(() => new ApiCustomerAccountDataSource());
  const source = sourceOverride ?? defaultSource;

  const [attempt, setAttempt] = useState(0);
  const [loadStatus, setLoadStatus] = useState<CustomerAccountLoadStatus>('loading');
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [account, setAccount] = useState<CustomerAccountSnapshot | null>(null);

  const [firstName, setFirstNameState] = useState('');
  const [lastName, setLastNameState] = useState('');
  const [nameErrors, setNameErrors] = useState<AccountNameFieldErrors>({});
  const [nameStatus, setNameStatus] = useState<AccountSaveStatus>('idle');
  const [nameError, setNameError] = useState<string | null>(null);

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
        setFirstNameState(data.firstName ?? '');
        setLastNameState(data.lastName ?? '');
        setNameErrors({});
        setNameStatus('idle');
        setNameError(null);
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

  const setFirstName = useCallback((value: string) => {
    setFirstNameState(value);
    setNameErrors((prev) => ({ ...prev, firstName: undefined }));
    setNameStatus((status) => (status === 'saving' ? status : 'idle'));
    setNameError(null);
  }, []);

  const setLastName = useCallback((value: string) => {
    setLastNameState(value);
    setNameErrors((prev) => ({ ...prev, lastName: undefined }));
    setNameStatus((status) => (status === 'saving' ? status : 'idle'));
    setNameError(null);
  }, []);

  const nameDirty =
    account !== null &&
    (firstName.trim() !== (account.firstName ?? '').trim() ||
      lastName.trim() !== (account.lastName ?? '').trim());

  const saveName = useCallback(() => {
    if (account === null || nameStatus === 'saving') return;
    const errors = validateNameDraft(firstName, lastName);
    setNameErrors(errors);
    if (errors.firstName !== undefined || errors.lastName !== undefined) return;

    setNameStatus('saving');
    setNameError(null);
    void (async () => {
      try {
        const identity = await source.updateName({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
        });
        setAccount((prev) => (prev === null ? prev : { ...prev, ...identity }));
        setFirstNameState(identity.firstName ?? '');
        setLastNameState(identity.lastName ?? '');
        setNameStatus('saved');
      } catch (err) {
        setNameError(toUserMessage(err, 'تعذّر حفظ البيانات الشخصية. حاول مرة أخرى.'));
        setNameStatus('error');
      }
    })();
  }, [account, nameStatus, firstName, lastName, source]);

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
    setContactErrors((prev) => ({ ...prev, currentPassword: undefined }));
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
        const contact: CustomerAccountContact = await source.updateContact(update);
        setAccount((prev) => (prev === null ? prev : { ...prev, ...contact }));
        setPhoneState(contact.phone);
        setEmailState(contact.email);
        setCurrentPasswordState('');
        setContactStatus('saved');
      } catch (err) {
        setContactError(toUserMessage(err, 'تعذّر حفظ بيانات الاتصال. حاول مرة أخرى.'));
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
    firstName,
    lastName,
    setFirstName,
    setLastName,
    nameErrors,
    nameDirty,
    nameStatus,
    nameError,
    saveName,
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
