-- Phase C KYC integrity: bind confirmed documents to the exact uploaded bytes.
-- Additive only; existing rows remain NULL and approval fails closed until re-confirmed.

ALTER TABLE "kyc_documents" ADD COLUMN "sha256" CHAR(64);
