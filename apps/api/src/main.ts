import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { ProblemJsonFilter } from './common/filters/problem-json.filter';
import { loadEnv } from './config/env';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  // rawBody: preserva o corpo cru p/ verificar a assinatura do webhook Stripe (S08.1).
  const app = await NestFactory.create(AppModule, { rawBody: true });

  app.setGlobalPrefix('v1'); // doc 06 §1 — versionada por prefixo
  app.use(cookieParser()); // lê o cookie httpOnly de refresh (doc 05 §3)
  app.useGlobalFilters(new ProblemJsonFilter());
  app.enableCors({ origin: env.WEB_ORIGIN, credentials: true });
  app.enableShutdownHooks();

  await app.listen(env.PORT);
  Logger.log(`API no ar em http://localhost:${env.PORT}/v1`, 'Bootstrap');
}

void bootstrap();
