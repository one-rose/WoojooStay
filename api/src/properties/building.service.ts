import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { Errors } from '../common/errors/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BuildingSource, type BuildingLookup } from './building.source.js';

/** 못 받았을 때 (error · off) 다시 물어보기까지 */
const RETRY_MS = 10 * 60 * 1000;

interface Stored extends BuildingLookup {
  /** 받아 올 때 쓴 업장 주소 — 업장 주소가 바뀌면 다시 받는다 */
  address: string;
}

/** 업장 건물 현황 — 건축물대장(공공데이터) + 우주스테이에 등록된 객실 */
@Injectable()
export class BuildingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly source: BuildingSource,
  ) {}

  async get(propertyId: string) {
    const p = await this.load(propertyId);
    const stored = p.buildingInfo as Stored | null;
    const failed = stored && (stored.status === 'error' || stored.status === 'off');
    const stale =
      !stored ||
      stored.address !== p.address ||
      (failed && (!p.buildingAt || Date.now() - p.buildingAt.getTime() > RETRY_MS));
    return stale ? this.refresh(propertyId) : this.view(propertyId, p, stored);
  }

  /** 다시 불러오기 */
  async refresh(propertyId: string) {
    const p = await this.load(propertyId);
    const found = await this.source.lookup(p.address);
    const stored: Stored = { address: p.address, ...found };
    const at = new Date();
    await this.prisma.property.update({
      where: { id: propertyId },
      data: { buildingInfo: stored as unknown as Prisma.InputJsonValue, buildingAt: at },
    });
    return this.view(propertyId, { ...p, buildingAt: at }, stored);
  }

  private async load(propertyId: string) {
    const p = await this.prisma.property.findUnique({
      where: { id: propertyId },
      select: { address: true, rooms: true, buildingInfo: true, buildingAt: true },
    });
    if (!p) throw Errors.notFound('업장');
    return p;
  }

  private async view(propertyId: string, p: { address: string; rooms: number; buildingAt: Date | null }, s: Stored) {
    const groups = await this.prisma.room.groupBy({
      by: ['floor'],
      where: { propertyId },
      _count: { _all: true },
    });
    const byFloor = groups
      .map((g) => ({ floor: g.floor, count: g._count._all }))
      .sort((a, b) => (a.floor ?? 9999) - (b.floor ?? 9999));
    return {
      status: s.status,
      address: p.address,
      roadAddress: s.roadAddress,
      title: s.title,
      floors: s.floors,
      fetchedAt: p.buildingAt?.toISOString() ?? null,
      rooms: {
        /** 업장 정보에 적은 객실 수 */
        registered: p.rooms,
        /** 현장 업무에 등록된 객실 */
        listed: byFloor.reduce((n, f) => n + f.count, 0),
        byFloor,
      },
    };
  }
}
