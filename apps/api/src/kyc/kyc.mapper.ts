/**
 * Pure row-to-DTO mappers for the KYC module. They take only the fields
 * selected by the services, so storage keys never reach a response.
 */

import type { KycDocumentMetadata, KycStatusValue, KycSubmissionView } from './kyc.types';
import type { KycDocumentTypeValue, KycRoleValue } from '../storage/kyc-validation';


export interface KycDocumentRowLike {
  id: string;
  type: string;
  mimeType: string;
  byteSize: number;
  confirmedAt: Date | null;
  createdAt: Date;
}

export interface KycSubmissionRowLike {
  id: string;
  role: string;
  status: string;
  version: number;
  submittedAt: Date | null;
  reviewedAt: Date | null;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  documents?: readonly KycDocumentRowLike[];
}

function toKycDocumentType(value: string): KycDocumentTypeValue {
  return value as KycDocumentTypeValue;
}

export function toKycDocumentMetadata(row: KycDocumentRowLike): KycDocumentMetadata {
  return {
    id: row.id,
    type: toKycDocumentType(row.type),
    mimeType: row.mimeType,
    byteSize: row.byteSize,
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toKycSubmissionView(row: KycSubmissionRowLike): KycSubmissionView {
  return {
    id: row.id,
    role: row.role as KycRoleValue,
    status: row.status as KycStatusValue,
    version: row.version,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    rejectionReason: row.rejectionReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    documents: (row.documents ?? []).map(toKycDocumentMetadata),
  };
}
