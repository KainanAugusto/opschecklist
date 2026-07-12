import { Module } from '@nestjs/common';
import { PublicController } from './public.controller';
import { PublicService } from './public.service';

/**
 * Domínio public (E09, RN-K) — biblioteca SEO e gerador de PDF do funil, sem
 * autenticação. PrismaService vem do módulo global; a geração de PDF reusa o
 * utilitário de `reports` (pdf-lib).
 */
@Module({
  controllers: [PublicController],
  providers: [PublicService],
})
export class PublicModule {}
