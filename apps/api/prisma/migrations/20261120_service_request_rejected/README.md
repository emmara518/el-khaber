# Applied migration â€” `ServiceRequestStatus.rejected`

Status: **INTEGRATED; applied to the disposable local test database. Production application remains an explicit deployment step.**

## What

Adds the `rejected` value to the `ServiceRequestStatus` PostgreSQL enum and
the matching Prisma enum value (already edited in `apps/api/prisma/schema.prisma`
in this workspace copy).

## Why

Approved Phase C lifecycle requires technician rejection to be represented as
`rejected` â€” never `cancelled` â€” so that:

- the request remains in history with a truthful status;
- no automatic reassignment happens;
- the request conversation becomes read-only;
- only an audited Super Admin reopen (`rejected â†’ pending`, same request /
  technician / conversation / history) can reactivate it.

## Apply checklist (owner)

1. Review `migration.sql`.
2. Move it to `apps/api/prisma/migrations/<timestamp>_service_request_rejected/`.
3. Apply with the normal controlled migration process (`prisma migrate deploy`
   or `prisma migrate dev` in a disposable environment first).
4. Run `prisma generate` â€” the generated client in `node_modules` currently
   does not know `rejected`; until it is regenerated the API cannot persist the
   new status at runtime.
5. Update the shared contract (see the report): `serviceRequestStatusSchema`,
   generated API contract types, OpenAPI contract schemas.
6. Rollback is not expressible as an enum-value removal without a destructive
   type rebuild; treat this as forward-only. Historical `cancelled`
   rejections are intentionally not rewritten.

