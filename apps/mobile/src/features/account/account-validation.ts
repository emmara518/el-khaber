export type AccountSaveStatus = 'idle' | 'saving' | 'saved' | 'error';
export type AccountPasswordStatus = 'idle' | 'saving' | 'changed' | 'error';

export interface AccountContactValues {
  readonly phone: string;
  readonly email: string;
}

export interface AccountContactDraft extends AccountContactValues {
  readonly currentPassword: string;
}

export interface AccountContactSaveInput extends AccountContactDraft {
  readonly phoneChanged: boolean;
  readonly emailChanged: boolean;
}

export type AccountContactField = 'phone' | 'email' | 'currentPassword' | 'form';

export interface AccountContactValidation {
  readonly errors: Partial<Record<AccountContactField, string>>;
  readonly phone: string;
  readonly email: string;
  readonly phoneChanged: boolean;
  readonly emailChanged: boolean;
}

export interface AccountNameFieldErrors {
  readonly firstName?: string;
  readonly lastName?: string;
}

export type AccountPasswordField = 'current' | 'next' | 'confirm';

export interface AccountPasswordDraft {
  readonly currentPassword: string;
  readonly newPassword: string;
  readonly confirmPassword: string;
}

const PHONE_RE = /^\+?[0-9]{7,15}$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const NAME_MAX = 128;

const ARABIC_DIGITS: Readonly<Record<string, string>> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

export function normalizePhone(value: string): string {
  const latin = Array.from(value)
    .map((char) => ARABIC_DIGITS[char] ?? char)
    .join('');
  return latin.replace(/[\s\-().]/gu, '');
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function validateContactDraft(
  draft: AccountContactDraft,
  initial: AccountContactValues,
): AccountContactValidation {
  const errors: Partial<Record<AccountContactField, string>> = {};
  const phone = normalizePhone(draft.phone);
  const email = normalizeEmail(draft.email);
  const initialPhone = normalizePhone(initial.phone);
  const initialEmail = normalizeEmail(initial.email);
  const phoneChanged = phone !== initialPhone;
  const emailChanged = email !== initialEmail;

  if (phone.length === 0) {
    if (initialPhone.length > 0) {
      errors.phone = 'لا يمكن حذف رقم الهاتف. أدخل رقمًا بديلًا.';
    }
  } else if (!PHONE_RE.test(phone)) {
    errors.phone = 'رقم الهاتف يجب أن يكون من ٧ إلى ١٥ رقمًا.';
  }

  if (email.length === 0) {
    if (initialEmail.length > 0) {
      errors.email = 'لا يمكن حذف البريد الإلكتروني. أدخل بريدًا بديلًا.';
    }
  } else if (!EMAIL_RE.test(email)) {
    errors.email = 'صيغة البريد الإلكتروني غير صحيحة.';
  }

  if (phone.length === 0 && email.length === 0) {
    errors.form = 'أدخل رقم هاتف أو بريدًا إلكترونيًا واحدًا على الأقل.';
  }

  if (phoneChanged || emailChanged) {
    if (draft.currentPassword.length === 0) {
      errors.currentPassword = 'أدخل كلمة المرور الحالية لتأكيد التغيير.';
    } else if (draft.currentPassword.length > 128) {
      errors.currentPassword = 'كلمة المرور الحالية طويلة جدًا.';
    }
  } else if (errors.form === undefined) {
    errors.form = 'لم تغيّر رقم الهاتف أو البريد الإلكتروني.';
  }

  return { errors, phone, email, phoneChanged, emailChanged };
}

export function validateNameDraft(
  firstName: string,
  lastName: string,
): AccountNameFieldErrors {
  const errors: { firstName?: string; lastName?: string } = {};
  const first = firstName.trim();
  const last = lastName.trim();
  if (first.length === 0) {
    errors.firstName = 'أدخل الاسم الأول.';
  } else if (Array.from(first).length > NAME_MAX) {
    errors.firstName = 'الاسم الأول يجب ألا يتجاوز ١٢٨ حرفًا.';
  }
  if (Array.from(last).length > NAME_MAX) {
    errors.lastName = 'اسم العائلة يجب ألا يتجاوز ١٢٨ حرفًا.';
  }
  return errors;
}

export function validatePasswordDraft(
  draft: AccountPasswordDraft,
): Partial<Record<AccountPasswordField, string>> {
  const errors: Partial<Record<AccountPasswordField, string>> = {};

  if (draft.currentPassword.length === 0) {
    errors.current = 'أدخل كلمة المرور الحالية.';
  } else if (draft.currentPassword.length > 128) {
    errors.current = 'كلمة المرور الحالية طويلة جدًا.';
  }

  if (draft.newPassword.length === 0) {
    errors.next = 'أدخل كلمة المرور الجديدة.';
  } else if (draft.newPassword.length < 10) {
    errors.next = 'كلمة المرور الجديدة يجب أن تكون ١٠ أحرف على الأقل.';
  } else if (draft.newPassword.length > 128) {
    errors.next = 'كلمة المرور الجديدة يجب ألا تتجاوز ١٢٨ حرفًا.';
  } else if (!/[A-Za-z]/u.test(draft.newPassword)) {
    errors.next = 'كلمة المرور الجديدة يجب أن تحتوي على حرف واحد على الأقل.';
  } else if (!/[0-9]/u.test(draft.newPassword)) {
    errors.next = 'كلمة المرور الجديدة يجب أن تحتوي على رقم واحد على الأقل.';
  } else if (draft.newPassword === draft.currentPassword) {
    errors.next = 'كلمة المرور الجديدة يجب أن تختلف عن الحالية.';
  }

  if (draft.confirmPassword.length === 0) {
    errors.confirm = 'أكّد كلمة المرور الجديدة.';
  } else if (draft.confirmPassword !== draft.newPassword) {
    errors.confirm = 'تأكيد كلمة المرور غير مطابق.';
  }

  return errors;
}

export function hasAccountFieldErrors(errors: Record<string, string | undefined>): boolean {
  return Object.values(errors).some((value) => value !== undefined);
}
