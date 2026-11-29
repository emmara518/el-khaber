import { describe, expect, it } from 'vitest';

import { assessRequiredSchema, type RequiredSchemaState } from './readiness';

const completeSchema: RequiredSchemaState = {
  users: true,
  serviceRequests: true,
  kycSubmissions: true,
  kycDocuments: true,
  signupVerificationTokens: true,
  rejectedEnum: true,
};

describe('readiness required schema', () => {
  it('accepts a fully migrated schema', () => {
    expect(assessRequiredSchema(completeSchema)).toBeNull();
  });

  it('rejects a missing required table', () => {
    expect(assessRequiredSchema({ ...completeSchema, kycDocuments: false })).toContain(
      'kyc_documents',
    );
  });

  it('rejects a missing lifecycle enum value', () => {
    expect(assessRequiredSchema({ ...completeSchema, rejectedEnum: false })).toContain(
      'rejected',
    );
  });

  it('fails closed when schema state is unavailable', () => {
    expect(assessRequiredSchema(undefined)).not.toBeNull();
  });
});
