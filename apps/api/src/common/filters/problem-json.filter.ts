import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { type Response } from 'express';

/**
 * Erros em problem+json (doc 06 §1): `{ type, title, status, detail, errors?[] }`.
 * Códigos de negócio estáveis viajam em `type` (ex.: `plan_limit_exceeded`),
 * definidos por quem lança a HttpException com um corpo estruturado.
 */
interface ProblemBody {
  type: string;
  title: string;
  detail?: string;
  errors?: unknown[];
}

@Catch()
export class ProblemJsonFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: ProblemBody = {
      type: 'about:blank',
      title: 'Internal Server Error',
    };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const raw = exception.getResponse();
      if (typeof raw === 'string') {
        body = { type: 'about:blank', title: raw };
      } else if (raw && typeof raw === 'object') {
        const obj = raw as Record<string, unknown>;
        body = {
          type: typeof obj.type === 'string' ? obj.type : 'about:blank',
          title:
            typeof obj.title === 'string'
              ? obj.title
              : typeof obj.message === 'string'
                ? obj.message
                : exception.name,
          detail: typeof obj.detail === 'string' ? obj.detail : undefined,
          errors: Array.isArray(obj.errors) ? obj.errors : undefined,
        };
      }
    }

    res.status(status).type('application/problem+json').json({ status, ...body });
  }
}
