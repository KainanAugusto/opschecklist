import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { User } from '@prisma/client';
import type { Request, Response } from 'express';
import { CurrentUser, type AuthContext } from '../../common/auth/current-user.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { loginSchema, registerSchema, type LoginDto, type RegisterDto } from './dto';
import { TokensService } from './tokens.service';

const REFRESH_COOKIE = 'opsck_rt';
const REFRESH_PATH = '/v1/auth';
const REFRESH_MAX_AGE = 30 * 24 * 60 * 60 * 1000; // 30d

/** Vista pública do usuário — nunca expõe hashes. */
function publicUser(user: User) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    locale: user.locale,
  };
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokensService,
  ) {}

  /** POST /v1/auth/register — S01.1 (conta→org→unidade + sessão). */
  @Post('register')
  async register(
    @Body(new ZodValidationPipe(registerSchema)) dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { organization, user, unit } = await this.auth.register(dto);
    this.issueSession(res, user);
    return {
      accessToken: this.tokens.signAccess({ sub: user.id, org: organization.id, role: user.role }),
      user: publicUser(user),
      organization: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        plan: organization.plan,
      },
      unit: { id: unit.id, name: unit.name, timezone: unit.timezone },
    };
  }

  /** POST /v1/auth/login */
  @Post('login')
  async login(
    @Body(new ZodValidationPipe(loginSchema)) dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = await this.auth.validateCredentials(dto.email, dto.password);
    if (!user) {
      throw new UnauthorizedException({
        type: 'invalid_credentials',
        title: 'E-mail ou senha inválidos',
      });
    }
    return {
      accessToken: this.issueSession(res, user),
      user: publicUser(user),
    };
  }

  /** POST /v1/auth/refresh — rotação do refresh (novo par a cada uso, doc 05 §3). */
  @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE];
    if (!token) throw new UnauthorizedException({ type: 'no_session', title: 'Sem sessão' });

    let sub: string;
    let org: string;
    try {
      ({ sub, org } = this.tokens.verifyRefresh(token));
    } catch {
      throw new UnauthorizedException({ type: 'invalid_token', title: 'Sessão expirada' });
    }

    const user = await this.auth.findActiveUser(sub, org);
    if (!user) throw new UnauthorizedException({ type: 'invalid_token', title: 'Sessão inválida' });

    return { accessToken: this.issueSession(res, user) };
  }

  /** POST /v1/auth/logout — limpa o cookie de refresh. */
  @Post('logout')
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(REFRESH_COOKIE, { path: REFRESH_PATH });
    return { ok: true };
  }

  /** GET /v1/auth/me — rota protegida (prova a sessão). */
  @UseGuards(JwtAuthGuard)
  @Get('me')
  async me(@CurrentUser() auth: AuthContext) {
    const user = await this.auth.findActiveUser(auth.userId, auth.orgId);
    if (!user) throw new UnauthorizedException({ type: 'invalid_token', title: 'Sessão inválida' });
    return { user: publicUser(user), role: auth.role };
  }

  /** Assina o par, grava o refresh como cookie httpOnly e devolve o access. */
  private issueSession(res: Response, user: User): string {
    const access = this.tokens.signAccess({
      sub: user.id,
      org: user.organizationId,
      role: user.role,
    });
    const refresh = this.tokens.signRefresh({ sub: user.id, org: user.organizationId });
    res.cookie(REFRESH_COOKIE, refresh, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: REFRESH_PATH,
      maxAge: REFRESH_MAX_AGE,
    });
    return access;
  }
}
