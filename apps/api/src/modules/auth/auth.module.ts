import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { TokensService } from './tokens.service';

/**
 * Domínio auth (doc 05 §3): registro self-service (S01.1), sessão JWT + refresh.
 * Exporta TokensService e JwtAuthGuard para os demais domínios protegerem rotas.
 */
@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, TokensService, JwtAuthGuard],
  exports: [AuthService, TokensService, JwtAuthGuard],
})
export class AuthModule {}
