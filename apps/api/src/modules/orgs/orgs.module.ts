import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OrgsController } from './orgs.controller';

/** Domínio orgs (doc 06 §2) — leitura da identidade/situação da organização. */
@Module({
  imports: [AuthModule],
  controllers: [OrgsController],
})
export class OrgsModule {}
