import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * Cliente Prisma como serviço injetável. O escopo de tenant (organization_id)
 * será injetado por extensão do client a partir do contexto de auth (doc 04 §4)
 * — ponto de enforcement camada 1. Aqui fica só o ciclo de vida da conexão.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
