/**
 * Local KYC DTO types. These are module-local on purpose: the shared
 * contract package and OpenAPI component schemas are owned elsewhere.
 * Every user-facing payload strips storage keys and signed URLs.
 */

import type { KycDocumentTypeValue, KycRoleValue } from '../storage/kyc-validation';

export type KycStatusValue = 'draft' | 'pending' | 'approved' | 'rejected';

/** Document metadata safe for the owning user / reviewing admin. */
export interface KycDocumentMetadata {
  id: string;
  type: KycDocumentTypeValue;
  mimeType: string;
  byteSize: number;
  confirmedAt: string | null;
  createdAt: string;
}

export interface KycSubmissionView {
  id: string;
  role: KycRoleValue;
  status: KycStatusValue;
  version: number;
  submittedAt: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
  documents: KycDocumentMetadata[];
}

export interface KycStatusView {
  submission: KycSubmissionView | null;
  requiredDocuments: readonly KycDocumentTypeValue[];
  missingDocuments: readonly KycDocumentTypeValue[];
}

export interface KycCreateSubmissionResult {
  submission: KycSubmissionView;
  created: boolean;
}

export interface KycDocumentUploadGrant {
  submissionId: string;
  type: KycDocumentTypeValue;
  uploadUrl: string;
  storageKey: string;
  requiredHeaders: Record<string, string>;
  expiresInSeconds: number;
  maxBytes: number;
}

export interface KycDocumentConfirmResult {
  submissionId: string;
  document: KycDocumentMetadata;
}

export interface AdminKycUserSummary {
  id: string;
  phone: string | null;
  email: string | null;
}

export interface AdminKycSubmissionListItem {
  id: string;
  userId: string;
  user: AdminKycUserSummary | null;
  role: KycRoleValue;
  status: KycStatusValue;
  version: number;
  submittedAt: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  documentCount: number;
}

export interface AdminKycSubmissionDetail {
  id: string;
  userId: string;
  user: AdminKycUserSummary | null;
  role: KycRoleValue;
  status: KycStatusValue;
  version: number;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedByAdminId: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
  documents: KycDocumentMetadata[];
}

export interface AdminKycDocumentUrl {
  documentId: string;
  submissionId: string;
  type: KycDocumentTypeValue;
  downloadUrl: string;
  expiresInSeconds: number;
}

export interface AdminKycDecisionResult {
  id: string;
  status: 'approved' | 'rejected';
  reviewedAt: string;
  reviewedByAdminId: string;
}
