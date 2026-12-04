import { Controller, Get, HttpException, HttpStatus, Injectable } from '@nestjs/common';

import { Public } from '../common/decorators';
import { StructuredLogger } from '../common/structured-logger';
import { PrismaService } from '../database/prisma.service';

import {
  assessRequiredSchema,
  assessRuntimeRole,
  READINESS_SQL,
  resolveReadinessStates,
  type ReadinessSqlRow,
} from './readiness';

interface LivenessResponse {
  status: 'ok';
  service: string;
}

interface ReadinessResponse {
  status: 'ready';
  checks: {
    database: 'ok';
    migrations: 'ok';
    schema: 'ok';
  };
}

/**
 * Non-sensitive build identification. Deployment verification compares this
 * commit with the intended release SHA; it never exposes configuration or
 * secrets. Platform-provided variables are read in precedence order.
 */
interface VersionResponse {
  status: 'ok';
  version: string;
  commit: string;
}

const COMMIT_ENV_KEYS = [
  'GIT_COMMIT_SHA',
  'RENDER_GIT_COMMIT',
  'RAILWAY_GIT_COMMIT_SHA',
  'VERCEL_GIT_COMMIT_SHA',
] as const;

function resolveCommit(): string {
  for (const key of COMMIT_ENV_KEYS) {
    const value = process.env[key]?.trim();
    if (value !== undefined && /^[0-9a-f]{7,40}$/i.test(value)) {
      return value.slice(0, 12).toLowerCase();
    }
  }
  return 'unknown';
}

function resolveVersion(): string {
  const value = process.env['APP_VERSION']?.trim();
  return value !== undefined && value !== '' ? value : '0.0.1';
}

@Injectable()
export class HealthService {
  private readonly logger = new StructuredLogger(HealthService.name);

  constructor(private readonly prisma: PrismaService) {}

  liveness(): LivenessResponse {
    return { status: 'ok', service: 'api' };
  }

  version(): VersionResponse {
    return { status: 'ok', version: resolveVersion(), commit: resolveCommit() };
  }


  async readiness(): Promise<ReadinessResponse> {
    try {
      // ONE statement, every check, every call (see READINESS_SQL in
      // ./readiness). Nothing is cached: a database that becomes
      // unavailable, loses a required table, or carries an unfinished
      // migration fails this call immediately — 'ready' can never go stale.
      // The users count is the live readability proof for a critical
      // migrated table (the role assessment rejects the zero-row RLS trap);
      // its numeric value itself is not part of the contract.
      const rows = await this.prisma.$queryRawUnsafe<ReadinessSqlRow[]>(READINESS_SQL);
      const { pending, roleState, schemaState } = resolveReadinessStates(rows[0]);
      void rows[0]?.usersCount;
      if (pending !== 0) {
        throw new Error(`database has ${String(pending)} unfinished migration(s)`);
      }
      // The role assessment prevents a zero-row RLS trap from being
      // reported as ready.
      const roleProblem = assessRuntimeRole(roleState);
      if (roleProblem !== null) {
        throw new Error(roleProblem);
      }
      const schemaProblem = assessRequiredSchema(schemaState);
      if (schemaProblem !== null) {
        throw new Error(schemaProblem);
      }
      return {
        status: 'ready',
        checks: { database: 'ok', migrations: 'ok', schema: 'ok' },
      };
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'database unreachable';
      this.logger.error('readiness check failed', {
        event: 'health.readiness.failed',
        durationMs: 0,
        detail,
      });
      throw new HttpException({ message: 'Service not ready' }, HttpStatus.SERVICE_UNAVAILABLE);
    }
  }
}

@Public()
@Controller()
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('health')
  live(): { data: LivenessResponse } {
    return { data: this.healthService.liveness() };
  }

  @Get('health/live')
  liveAlias(): { data: LivenessResponse } {
    return { data: this.healthService.liveness() };
  }

  @Get('ready')
  ready(): Promise<{ data: ReadinessResponse }> {
    return this.healthService.readiness().then((result) => ({ data: result }));
  }

  @Get('version')
  version(): { data: VersionResponse } {
    return { data: this.healthService.version() };
  }
}
