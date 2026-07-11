import { BadRequestException, Body, Controller, Post, UseGuards } from '@nestjs/common';
import { syncBatchRequest } from '@opsck/shared';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SyncService } from './sync.service';

@UseGuards(JwtAuthGuard)
@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  /**
   * POST /v1/sync/mutations — lote de mutações offline (doc 06 §3).
   *
   * O operador é o usuário autenticado (JwtAuthGuard). O caminho online (S04.1,
   * um lote de 1) e o caminho offline (S04.2, fila Dexie) usam o mesmo endpoint;
   * o servidor é idempotente por client_uuid, então os dois convivem.
   */
  @Post('mutations')
  async mutations(
    @CurrentUser() auth: AuthContext,
    @Body() body: unknown,
  ): Promise<{ results: unknown[] }> {
    const parsed = syncBatchRequest.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        type: 'invalid_batch',
        title: 'Lote de mutações inválido',
        errors: parsed.error.issues,
      });
    }
    const results = await this.sync.applyBatch(auth.userId, parsed.data.mutations);
    return { results };
  }
}
