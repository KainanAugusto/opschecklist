import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { generatePdfSchema, type GeneratePdfDto } from './dto';
import { PublicService } from './public.service';

/**
 * Rotas PÚBLICAS (E09, RN-K) — sem autenticação. Biblioteca SEO (RN-K03) +
 * gerador de PDF do funil (RN-K01/K02). Escrita sem token não é barrada pelo
 * ReadOnlyGuard (que só age em sessões autenticadas).
 */
@Controller('public')
export class PublicController {
  constructor(private readonly service: PublicService) {}

  /** GET /v1/public/templates?segment=&locale= — biblioteca por segmento (RN-K03). */
  @Get('templates')
  async list(@Query('segment') segment?: string, @Query('locale') locale?: string) {
    return { data: await this.service.list(segment, locale || undefined) };
  }

  /** GET /v1/public/segments?locale= — segmentos com modelos (índice SEO). */
  @Get('segments')
  async segments(@Query('locale') locale?: string) {
    return { data: await this.service.segments(locale || undefined) };
  }

  /** GET /v1/public/sitemap?locale= — slugs publicados (para o sitemap). */
  @Get('sitemap')
  async sitemap(@Query('locale') locale?: string) {
    return { data: await this.service.allSlugs(locale || undefined) };
  }

  /** GET /v1/public/templates/:slug?locale= — detalhe com itens (HTML SEO + gerador). */
  @Get('templates/:slug')
  async detail(@Param('slug') slug: string, @Query('locale') locale?: string) {
    const t = await this.service.detail(slug, locale || undefined);
    if (!t) throw new NotFoundException({ type: 'not_found', title: 'Modelo não encontrado' });
    return t;
  }

  /**
   * POST /v1/public/generate-pdf — PDF com marca d'água (RN-K01). 402 +
   * `account_required` quando o dispositivo excede 3/dia (RN-K02).
   */
  @Post('generate-pdf')
  @Header('Cache-Control', 'no-store')
  @HttpCode(HttpStatus.OK)
  async generate(
    @Body(new ZodValidationPipe(generatePdfSchema)) dto: GeneratePdfDto,
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.service.generatePdf(dto);
    if (result.limited) {
      res.status(HttpStatus.PAYMENT_REQUIRED).json({
        type: 'account_required',
        title: `Limite de ${result.limit} downloads/dia atingido. Crie uma conta grátis para continuar.`,
        limit: result.limit,
      });
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="checklist.pdf"`);
    res.send(Buffer.from(result.pdf));
  }
}
