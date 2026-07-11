import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PublicLibraryService } from './public-library.service';

const DEFAULT_LOCALE = 'pt-BR';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('public-library')
export class PublicLibraryController {
  constructor(private readonly library: PublicLibraryService) {}

  /** GET /v1/public-library?locale= — modelos prontos por segmento (S02.3). */
  @Get()
  async list(@Query('locale') locale?: string) {
    const rows = await this.library.list(locale || DEFAULT_LOCALE);
    return {
      data: rows.map((t) => ({
        id: t.id,
        segment: t.segment,
        title: t.title,
        description: t.description,
        itemCount: Array.isArray(t.items) ? t.items.length : 0,
      })),
    };
  }

  /** GET /v1/public-library/:id — detalhe com itens (prévia antes de importar). */
  @Get(':id')
  async detail(@Param('id') id: string) {
    const t = await this.library.detail(id);
    if (!t) throw new NotFoundException({ type: 'not_found', title: 'Modelo não encontrado' });
    return {
      id: t.id,
      segment: t.segment,
      title: t.title,
      description: t.description,
      items: Array.isArray(t.items) ? t.items : [],
    };
  }

  /** POST /v1/public-library/:id/import — copia para a organização (S02.3). */
  @Post(':id/import')
  @Roles('admin', 'manager')
  async import(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    const res = await this.library.importToOrg(auth.orgId, auth.userId, id);
    if ('error' in res) {
      throw new BadRequestException({ type: 'not_found', title: 'Modelo não encontrado' });
    }
    return { templateId: res.templateId };
  }
}
