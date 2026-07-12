import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { StorageService } from './storage.service';

/** Upload de evidência (RN-E04 assinatura, RN-E09 foto). Base64 no corpo — os
 *  arquivos aqui são pequenos (assinatura/foto de checklist). */
const uploadSchema = z.object({
  kind: z.enum(['signature', 'photo']),
  contentType: z.string().min(1),
  data: z.string().min(1), // base64 puro (sem prefixo data:)
});
type UploadDto = z.infer<typeof uploadSchema>;

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB — teto defensivo
const KEY_PART = /^[a-z]+$/;
const KEY_NAME = /^[a-f0-9-]+\.(png|jpg|webp)$/i;

@Controller()
export class FilesController {
  constructor(private readonly storage: StorageService) {}

  /** POST /v1/uploads — guarda a evidência e devolve a chave opaca. */
  @UseGuards(JwtAuthGuard)
  @Post('uploads')
  async upload(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(uploadSchema)) dto: UploadDto,
  ) {
    if (!this.storage.isSupportedType(dto.contentType)) {
      throw new BadRequestException({ type: 'unsupported_type', title: 'Formato não suportado' });
    }
    const buffer = Buffer.from(dto.data, 'base64');
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) {
      throw new BadRequestException({ type: 'invalid_size', title: 'Arquivo vazio ou grande demais' });
    }
    // Chave inclui a org (isolamento) + o tipo; o nome é um uuid inviolável.
    const prefix = `${auth.orgId}/${dto.kind === 'signature' ? 'signatures' : 'photos'}`;
    const stored = await this.storage.put(prefix, dto.contentType, buffer);
    return { key: stored.key, contentHash: stored.contentHash, bytes: stored.bytes };
  }

  /**
   * GET /v1/files/:org/:kind/:name — serve a evidência. Em dev a chave (uuid)
   * é inviolável e a URL faz o papel do presigned S3; em produção isto vira
   * redirect/presigned. Público de propósito (para <img src>).
   */
  @Get('files/:org/:kind/:name')
  async serve(
    @Param('org') org: string,
    @Param('kind') kind: string,
    @Param('name') name: string,
    @Res() res: Response,
  ) {
    if (!KEY_PART.test(kind) || !KEY_NAME.test(name) || !/^[a-f0-9-]+$/i.test(org)) {
      throw new NotFoundException({ type: 'not_found', title: 'Arquivo não encontrado' });
    }
    const key = `${org}/${kind}/${name}`;
    try {
      const buffer = await this.storage.get(key);
      res.setHeader('Content-Type', this.storage.contentTypeFor(key));
      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      res.send(buffer);
    } catch {
      throw new NotFoundException({ type: 'not_found', title: 'Arquivo não encontrado' });
    }
  }
}
