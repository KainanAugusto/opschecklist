import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class UnitsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Unidades da organização com seus setores (RN-B01/B02). */
  list(orgId: string) {
    return this.prisma.unit.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'asc' },
      include: { sectors: { select: { id: true, name: true }, orderBy: { position: 'asc' } } },
    });
  }
}
