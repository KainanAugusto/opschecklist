import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { ZodSchema } from 'zod';

/**
 * Valida o corpo/params contra um schema Zod (fonte da verdade, packages/shared)
 * e devolve erros em problem+json (doc 06 §1).
 */
export class ZodValidationPipe<T> implements PipeTransform {
  constructor(private readonly schema: ZodSchema<T>) {}

  transform(value: unknown): T {
    const parsed = this.schema.safeParse(value);
    if (!parsed.success) {
      throw new BadRequestException({
        type: 'validation_error',
        title: 'Dados inválidos',
        errors: parsed.error.issues,
      });
    }
    return parsed.data;
  }
}
