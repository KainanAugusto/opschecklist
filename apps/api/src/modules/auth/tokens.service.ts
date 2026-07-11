import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Role } from '@opsck/shared';

/** Claims do access token (curto, 15 min) — carrega o tenant e o papel. */
export interface AccessClaims {
  sub: string; // userId
  org: string; // organizationId — o tenant vem SEMPRE do token (doc 06 §1)
  role: Role;
}

/** Claims do refresh token (longo, httpOnly cookie). */
export interface RefreshClaims {
  sub: string;
  org: string;
}

const ACCESS_TTL = '15m'; // doc 05 §3
const REFRESH_TTL = '30d';

@Injectable()
export class TokensService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;

  constructor(
    private readonly jwt: JwtService,
    config: ConfigService,
  ) {
    this.accessSecret = config.getOrThrow<string>('JWT_ACCESS_SECRET');
    this.refreshSecret = config.getOrThrow<string>('JWT_REFRESH_SECRET');
  }

  signAccess(claims: AccessClaims): string {
    return this.jwt.sign(claims, { secret: this.accessSecret, expiresIn: ACCESS_TTL });
  }

  signRefresh(claims: RefreshClaims): string {
    return this.jwt.sign(claims, { secret: this.refreshSecret, expiresIn: REFRESH_TTL });
  }

  verifyAccess(token: string): AccessClaims {
    return this.jwt.verify<AccessClaims>(token, { secret: this.accessSecret });
  }

  verifyRefresh(token: string): RefreshClaims {
    return this.jwt.verify<RefreshClaims>(token, { secret: this.refreshSecret });
  }
}
