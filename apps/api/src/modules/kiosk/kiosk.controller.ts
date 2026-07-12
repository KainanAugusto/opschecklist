import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { RN } from '@opsck/shared';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TokensService } from '../auth/tokens.service';
import { KioskService } from './kiosk.service';
import {
  kioskLoginSchema,
  provisionDeviceSchema,
  type KioskLoginDto,
  type ProvisionDeviceDto,
} from './dto';

@Controller('kiosk')
export class KioskController {
  constructor(
    private readonly kiosk: KioskService,
    private readonly tokens: TokensService,
  ) {}

  /** POST /v1/kiosk/devices — provisiona dispositivo (RN-A07). Token exibido 1 vez. */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'manager')
  @Post('devices')
  async provision(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(provisionDeviceSchema)) dto: ProvisionDeviceDto,
  ) {
    const { device, token } = await this.kiosk.provision(auth.orgId, auth.userId, dto);
    return {
      token, // única vez — o Gestor cola no tablet para parear o quiosque
      device: {
        id: device.id,
        name: device.name,
        unitId: device.unitId,
        expiresAt: device.expiresAt.toISOString(),
      },
    };
  }

  /** GET /v1/kiosk/devices — lista dispositivos e seus status. */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'manager')
  @Get('devices')
  async list(@CurrentUser() auth: AuthContext) {
    return { data: await this.kiosk.list(auth.orgId) };
  }

  /** DELETE /v1/kiosk/devices/:id — revogação remota (RN-A07). */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'manager')
  @Delete('devices/:id')
  async revoke(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.kiosk.revoke(auth.orgId, auth.userId, id);
  }

  /**
   * POST /v1/kiosk/login — público: operador entra por PIN no dispositivo pareado.
   * Devolve uma sessão CURTA de operador (access token de 15 min, sem refresh):
   * expira por inatividade e o cliente a encerra ao concluir/abandonar (RN-A07).
   */
  @Post('login')
  async login(@Body(new ZodValidationPipe(kioskLoginSchema)) dto: KioskLoginDto) {
    const r = await this.kiosk.loginWithPin(dto);
    const accessToken = this.tokens.signAccess({ sub: r.operator.id, org: r.orgId, role: 'operator' });
    return {
      accessToken,
      operator: { id: r.operator.id, name: r.operator.name },
      unit: { id: r.unitId },
      idleMinutes: RN.kiosk.operatorIdleMinutes,
    };
  }
}
