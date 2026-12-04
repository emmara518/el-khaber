/**
 * Deterministic zod -> OpenAPI 3.0 JSON Schema adapter.
 *
 * Zod 4 can emit JSON Schema natively for the constructs used by
 * `@khabir/shared-validation`. We target OpenAPI 3.0 so request schemas
 * stay compatible with the generated contract. Runtime refinements remain
 * enforced by `ZodValidationPipe`; unrepresentable constructs are emitted
 * permissively instead of breaking document generation.
 */

import { z, type ZodTypeAny } from 'zod';

type JsonObject = Record<string, unknown>;

export function zodToJsonSchema(input: ZodTypeAny): JsonObject {
  const generated = z.toJSONSchema(input, {
    target: 'openapi-3.0',
    io: 'input',
    unrepresentable: 'any',
  }) as JsonObject;
  const { $schema: _schema, ...schema } = generated;
  void _schema;
  return schema;
}
