/**
 * Global exception filter. Converts any thrown error into the standard
 * `ApiError` envelope defined in `docs/07_API.md §3`. Internal error
 * details (stack traces, SQL messages) are NEVER leaked in production.
 *
 * Source: docs/05_TECH_ARCHITECTURE.md §20, §22; docs/10_ENGINEERING_RULES.md §24.
 */

import { ERROR_CODE, type ApiError, type ErrorCode } from '@khabir/shared-types';
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';

import { getConfig } from '../config/app.config';

import { ApiException } from './errors';
import { getRequestId, requestContext, REQUEST_ID_HEADER } from './request-context';
import { StructuredLogger } from './structured-logger';

import type { Request, Response } from 'express';

/**
 * Canonical 429 message for non-domain rate-limit rejections (Arabic-first,
 * established envelope style — same register as LoginLockedException). Used
 * for every non-ApiException 429 so the raw library text ("ThrottlerException:
 * Too Many Requests") can never reach a client.
 */
const RATE_LIMITED_MESSAGE_AR = 'تم تجاوز الحد المسموح من الطلبات. حاول بعد قليل';

interface ErrorLogEntry {
  ts: string;
  level: 'warn' | 'error';
  requestId: string | undefined;
  method: string;
  path: string;
  status: number;
  code: ErrorCode;
  durationMs: number;
  message: string;
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new StructuredLogger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const config = getConfig();

    let status = 500;
    let code: ErrorCode = ERROR_CODE.INTERNAL_ERROR;
    let message = 'Internal server error';
    let fields: Record<string, string> | undefined;
    let stack: string | undefined;

    if (exception instanceof ApiException) {
      status = exception.status;
      code = exception.code;
      message = exception.message;
      fields = exception.fields;
    } else if (exception instanceof ThrottlerException) {
      // Rate-limit defect (perf-remediation P1): the general-budget
      // ThrottlerException used to fall through the generic HttpException
      // branch, whose string-body path left `code` at INTERNAL_ERROR and
      // surfaced the raw library text ("ThrottlerException: Too Many
      // Requests"). It now maps to the canonical envelope: HTTP 429,
      // code RATE_LIMITED, Arabic message, no library text. The guard has
      // already written the Retry-After response header BEFORE throwing
      // (ThrottlerGuard.throwThrottlingException), so this branch must not
      // clear or overwrite it — the header survives the mapping untouched.
      status = exception.getStatus();
      code = ERROR_CODE.RATE_LIMITED;
      message = RATE_LIMITED_MESSAGE_AR;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        // Author-supplied HttpException text is safe to surface, EXCEPT for
        // 429s: a non-ApiException 429 is a rate-limit family error, so emit
        // the canonical Arabic message and never leak the raw body text.
        message = status === 429 ? RATE_LIMITED_MESSAGE_AR : body;
        // A string-body HttpException previously kept the default
        // INTERNAL_ERROR code regardless of its status. Map the status like
        // the object-body path does so e.g. a raw 404 no longer reports
        // code INTERNAL_ERROR.
        code = mapStatusToCode(status);
      } else if (body && typeof body === 'object') {
        const obj = body as Record<string, unknown>;
        const m = obj['message'];
        if (typeof m === 'string') {
          message = m;
        } else if (Array.isArray(m) && m.length > 0) {
          message = m.join('; ');
        }
        // Map NestJS BadRequestException to VALIDATION_ERROR.
        code = status === 400 ? ERROR_CODE.VALIDATION_ERROR : mapStatusToCode(status);
      }
    } else if (exception instanceof Error) {
      stack = exception.stack;
    }

    // Never leak internal error details in production.
    if (config.env === 'production' && status >= 500) {
      message = 'Internal server error';
    }

    const requestId = getRequestId() ?? req.requestId;
    const store = requestContext.getStore();
    const durationMs = store ? Date.now() - store.startedAt : 0;

    this.log(req, status, code, durationMs, stack);

    if (requestId !== undefined) {
      res.setHeader(REQUEST_ID_HEADER, requestId);
    }
    // Honest rate-limit signaling (F-1): when the domain error carries a
    // retry hint, surface it as a standard Retry-After response header.
    // It is deliberately NOT part of the JSON envelope.
    if (
      exception instanceof ApiException &&
      exception.retryAfterSeconds !== undefined &&
      Number.isFinite(exception.retryAfterSeconds) &&
      exception.retryAfterSeconds > 0
    ) {
      res.setHeader('Retry-After', String(Math.ceil(exception.retryAfterSeconds)));
    }
    const body: ApiError = {
      error: {
        code,
        message,
        requestId,
        ...(fields !== undefined ? { fields } : {}),
      },
    };

    res.status(status).json(body);
  }

  /**
   * Structured error log (Task 10C §10). Error responses are logged here
   * (the interceptor owns success logs) so every response has exactly one
   * correlated log line. Path excludes the query string; bodies, headers,
   * and tokens are never logged. Unhandled 5xx additionally log the stack.
   */
  private log(req: Request, status: number, code: ErrorCode, durationMs: number, stack?: string): void {
    const entry: ErrorLogEntry = {
      ts: new Date().toISOString(),
      level: status >= 500 ? 'error' : 'warn',
      requestId: getRequestId() ?? req.requestId,
      method: req.method,
      path: req.path,
      status,
      code,
      durationMs,
      message: req.method + ' ' + req.path + ' -> ' + status,
    };
    const line = JSON.stringify(entry);
    if (status >= 500 && stack !== undefined) {
      this.logger.error(line + ' — ' + stack, {
        event: 'http.error',
        durationMs,
        status,
        code,
        method: req.method,
        path: req.path,
      });
    } else if (status >= 500) {
      this.logger.error(line, {
        event: 'http.error',
        durationMs,
        status,
        code,
        method: req.method,
        path: req.path,
      });
    } else {
      this.logger.warn(line, {
        event: 'http.error',
        durationMs,
        status,
        code,
        method: req.method,
        path: req.path,
      });
    }
  }
}

function mapStatusToCode(status: number): ErrorCode {
  switch (status) {
    case 400:
      return ERROR_CODE.VALIDATION_ERROR;
    case 401:
      return ERROR_CODE.AUTH_INVALID;
    case 403:
      return ERROR_CODE.FORBIDDEN;
    case 404:
      return ERROR_CODE.NOT_FOUND;
    case 409:
      return ERROR_CODE.CONFLICT;
    case 429:
      return ERROR_CODE.RATE_LIMITED;
    case 503:
      return ERROR_CODE.SERVICE_UNAVAILABLE;
    default:
      return ERROR_CODE.INTERNAL_ERROR;
  }
}
