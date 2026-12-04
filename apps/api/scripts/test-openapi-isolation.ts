import assert from 'node:assert/strict';

import { NestApplication } from '@nestjs/core';

import { PrismaService } from '../src/database/prisma.service';

async function main(): Promise<void> {
  const prismaPrototype = PrismaService.prototype as unknown as Record<
    string,
    (...args: unknown[]) => unknown
  >;

  let connectCalls = 0;
  const queryCalls = {
    $queryRaw: 0,
    $queryRawUnsafe: 0,
    $executeRaw: 0,
    $executeRawUnsafe: 0,
  };

  prismaPrototype.$connect = async () => {
    connectCalls += 1;
  };

  for (const method of Object.keys(queryCalls) as Array<keyof typeof queryCalls>) {
    prismaPrototype[method] = async () => {
      queryCalls[method] += 1;
    };
  }

  let listenCalls = 0;
  const applicationPrototype = NestApplication.prototype as unknown as Record<
    string,
    (...args: unknown[]) => unknown
  >;
  applicationPrototype.listen = async () => {
    listenCalls += 1;
    throw new Error('OpenAPI generation must not start an HTTP listener');
  };

  const { buildOpenApiDocument } = await import('./generate-openapi');
  const document = (await buildOpenApiDocument()) as {
    paths: Record<string, unknown>;
    components: { schemas: Record<string, unknown> };
  };

  const pathNames = Object.keys(document.paths);
  assert.ok(pathNames.some((path) => path.endsWith('/kyc/status')), 'KYC status route missing');
  assert.ok(
    pathNames.some((path) => path.endsWith('/customer/profile')),
    'Customer profile route missing',
  );
  assert.ok(
    pathNames.some((path) => path.endsWith('/admin/kyc/submissions')),
    'Admin KYC route missing',
  );

  const schemas = document.components.schemas;
  assert.ok(schemas['CustomerProfileDto'], 'CustomerProfileDto missing');
  assert.ok(schemas['KycStatusDto'], 'KycStatusDto missing');
  assert.ok(schemas['KycSubmissionDto'], 'KycSubmissionDto missing');
  assert.ok(schemas['AdminKycSubmissionDto'], 'AdminKycSubmissionDto missing');

  const authUser = schemas['AuthUserDto'] as
    | { properties?: Record<string, unknown> }
    | undefined;
  assert.ok(authUser?.properties?.['emailChangePending'], 'AuthUserDto email-change field missing');
  assert.ok(authUser?.properties?.['pendingEmail'], 'AuthUserDto pending-email field missing');

  assert.equal(connectCalls, 0, 'Prisma $connect was called');
  for (const [method, calls] of Object.entries(queryCalls)) {
    assert.equal(calls, 0, `Prisma ${method} was called`);
  }
  assert.equal(listenCalls, 0, 'Nest HTTP listener was started');

  await (Object.create(PrismaService.prototype) as PrismaService).onModuleInit();
  assert.equal(connectCalls, 0, 'Prisma $connect was called by onModuleInit');

  console.log(
    'OPENAPI_ISOLATION_PASS: no Prisma connection/query and no HTTP listener; KYC/account metadata present',
  );
}

main().catch((error: unknown) => {
  console.error('OPENAPI_ISOLATION_FAIL', error);
  process.exitCode = 1;
});
