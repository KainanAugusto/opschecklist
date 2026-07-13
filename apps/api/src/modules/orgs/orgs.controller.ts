import { Controller, Get, UseGuards } from '@nestjs/common';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { PrismaService } from '../../common/prisma/prisma.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

/** Dados da organização (doc 06 §2). O tenant vem do token, nunca de parâmetro. */
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('org')
export class OrgsController {
  constructor(private readonly prisma: PrismaService) {}

  /** GET /v1/org — identidade e situação da organização. */
  @Get()
  @Roles('admin', 'manager')
  async get(@CurrentUser() auth: AuthContext) {
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: auth.orgId },
      select: { id: true, name: true, slug: true, plan: true, accountStatus: true, locale: true },
    });
    return org;
  }
}
