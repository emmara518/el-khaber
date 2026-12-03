-- DB-010 (perf-remediation): index the public technician discovery sort.
--
-- GET /technicians (docs/07_API.md §6) filters
-- verification_status = 'verified' and orders by
-- rating_average DESC NULLS LAST, rating_count DESC, id ASC. The two
-- existing single-column indexes serve the filter and the rating column
-- separately, so PostgreSQL scanned all verified technicians and sorted
-- the result on every discovery request. The composite index lets the
-- planner read the filter + leading sort directly from the index
-- (residual keys resolved with an incremental sort).
--
-- Additive only; the existing single-column indexes remain for other
-- predicates. Deployment applies via `prisma migrate deploy` (release
-- runbook step; never auto-applied by this repository).
--
-- Matches schema.prisma:
--   @@index([verificationStatus, ratingAverage(sort: Desc, nulls: Last)])

CREATE INDEX "technician_profiles_verification_status_rating_average_idx"
  ON "technician_profiles"("verification_status", "rating_average" DESC NULLS LAST);
