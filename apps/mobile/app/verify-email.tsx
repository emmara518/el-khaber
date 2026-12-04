/**
 * Route entry: email verification.
 *
 * The email worker links here as `/verify-email?token=…`. Presentation,
 * URL-token parsing and the one-shot `POST /auth/verify-email` call live in
 * the `auth/email-verification` feature.
 */

import { EmailVerificationScreen } from '../src/features/auth/email-verification/email-verification-screen';

export default function VerifyEmailRoute() {
  return <EmailVerificationScreen />;
}
