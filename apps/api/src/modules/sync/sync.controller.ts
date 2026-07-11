import { BadRequestException, Body, Controller, Headers, Post } from '@nestjs/common';
import { syncBatchRequest } from '@opsck/shared';
import { SyncService } from './sync.service';

@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  /**
   * POST /v1/sync/mutations — lote de mutações offline (doc 06 §3).
   *
   * NOTA DO SPIKE: a autenticação real (JWT + sessão de quiosque) chega no
   * Sprint 1. Aqui o operador é identificado por header temporário
   * `X-Debug-User-Id`. Substituir por guard de auth em S1.
   */
  @Post('mutations')
  async mutations(
    @Headers('x-debug-user-id') userId: string | undefined,
    @Body() body: unknown,
  ): Promise<{ results: unknown[] }> {
    if (!userId) {
      throw new BadRequestException({
        type: 'missing_user',
        title: 'X-Debug-User-Id é obrigatório no spike',
      });
    }
    const parsed = syncBatchRequest.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        type: 'invalid_batch',
        title: 'Lote de mutações inválido',
        errors: parsed.error.issues,
      });
    }
    const results = await this.sync.applyBatch(userId, parsed.data.mutations);
    return { results };
  }
}
