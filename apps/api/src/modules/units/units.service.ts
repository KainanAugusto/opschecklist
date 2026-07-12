import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { CreateSectorDto, UpdateUnitDto } from './dto';

@Injectable()
export class UnitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Unidades da organização com seus setores (RN-B01/B02). */
  list(orgId: string) {
    return this.prisma.unit.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'asc' },
      include: { sectors: { select: { id: true, name: true }, orderBy: { position: 'asc' } } },
    });
  }

  /** Atualiza nome/fuso/ativo de uma unidade (RN-B03/B04). Escopo por organização. */
  async update(orgId: string, actorId: string, unitId: string, dto: UpdateUnitDto) {
    const unit = await this.mustFind(orgId, unitId);
    const updated = await this.prisma.unit.update({
      where: { id: unit.id },
      data: { name: dto.name, timezone: dto.timezone, active: dto.active },
    });
    await this.audit.record({
      orgId,
      actorId,
      action: 'unit.updated',
      entityType: 'unit',
      entityId: unitId,
      diff: { ...dto },
    });
    return updated;
  }

  /** Cria um setor na unidade (RN-B02), posicionado ao fim. */
  async addSector(orgId: string, actorId: string, unitId: string, dto: CreateSectorDto) {
    await this.mustFind(orgId, unitId);
    const count = await this.prisma.sector.count({ where: { unitId } });
    const sector = await this.prisma.sector.create({
      data: { unitId, name: dto.name, position: count },
    });
    await this.audit.record({
      orgId,
      actorId,
      action: 'sector.created',
      entityType: 'sector',
      entityId: sector.id,
      diff: { unitId, name: dto.name },
    });
    return { id: sector.id, name: sector.name };
  }

  /** Remove um setor da unidade (RN-B02). */
  async removeSector(orgId: string, actorId: string, unitId: string, sectorId: string) {
    await this.mustFind(orgId, unitId);
    const sector = await this.prisma.sector.findFirst({ where: { id: sectorId, unitId } });
    if (!sector) {
      throw new NotFoundException({ type: 'sector_not_found', title: 'Setor inexistente' });
    }
    await this.prisma.sector.delete({ where: { id: sectorId } });
    await this.audit.record({
      orgId,
      actorId,
      action: 'sector.deleted',
      entityType: 'sector',
      entityId: sectorId,
      diff: { unitId },
    });
    return { ok: true };
  }

  private async mustFind(orgId: string, unitId: string) {
    const unit = await this.prisma.unit.findFirst({ where: { id: unitId, organizationId: orgId } });
    if (!unit)
      throw new NotFoundException({ type: 'unit_not_found', title: 'Unidade inexistente' });
    return unit;
  }
}
