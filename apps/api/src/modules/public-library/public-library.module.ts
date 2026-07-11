import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PublicLibraryController } from './public-library.controller';
import { PublicLibraryService } from './public-library.service';

/**
 * Domínio public-library (S02.3) — biblioteca de modelos prontos por segmento;
 * importar = copiar para a organização como template editável. AuthModule dá o
 * JwtAuthGuard; AuditService é global.
 */
@Module({
  imports: [AuthModule],
  controllers: [PublicLibraryController],
  providers: [PublicLibraryService],
})
export class PublicLibraryModule {}
