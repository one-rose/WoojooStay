import { Injectable, Logger, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { from, mergeMap, type Observable } from 'rxjs';
import type { AuthAdmin } from '../common/decorators/auth.decorators.js';
import { CHANNEL_CATALOG } from '../connectors/catalog.js';
import { PrismaService } from '../prisma/prisma.service.js';

interface Req {
  method: string;
  route?: { path?: string };
  params: Record<string, string>;
  body: Record<string, string | undefined> | undefined;
  admin?: AuthAdmin;
}

type Entry = { action: string; summary: string; targetType?: string; targetId?: string };
type Rule = (req: Req, result: unknown, names: Names) => Promise<Entry | null>;
type Names = { property: (id?: string) => Promise<string>; admin: (id?: string) => Promise<string> };

const INQUIRY: Record<string, string> = { NEW: '접수', CONTACTED: '연락함', DONE: '완료' };

/** 바꾸는 요청마다 남길 한 줄 — 경로 끝(':id' 그대로)으로 찾는다 */
const RULES: [string, Rule][] = [
  [
    'PATCH properties/:id/manager',
    async (r, _res, n) => ({
      action: 'property.manager',
      summary: `${await n.property(r.params.id)} 담당 운영자를 ${r.body?.managerId ? await n.admin(r.body.managerId) : '미지정'}(으)로 바꿈`,
      targetType: 'property',
      targetId: r.params.id,
    }),
  ],
  [
    'PATCH properties/:id/pilot',
    async (r, _res, n) => ({
      action: 'property.pilot',
      summary: r.body?.group
        ? `${await n.property(r.params.id)} 실증 업장 지정 (${r.body.group})`
        : `${await n.property(r.params.id)} 실증 업장 해제`,
      targetType: 'property',
      targetId: r.params.id,
    }),
  ],
  [
    'PUT properties/:id/pilot-survey',
    async (r, _res, n) => ({
      action: 'property.survey',
      summary: `${await n.property(r.params.id)} 실증 설문 값 고침`,
      targetType: 'property',
      targetId: r.params.id,
    }),
  ],
  [
    'POST properties/:id/notes',
    async (r, _res, n) => ({
      action: 'property.note',
      summary: `${await n.property(r.params.id)} 지원 메모 남김`,
      targetType: 'property',
      targetId: r.params.id,
    }),
  ],
  [
    'DELETE properties/:id/notes/:noteId',
    async (r, _res, n) => ({
      action: 'property.note.remove',
      summary: `${await n.property(r.params.id)} 지원 메모 지움`,
      targetType: 'property',
      targetId: r.params.id,
    }),
  ],
  [
    'POST sync-issues/:id/retry',
    async (r, res, n) => {
      const c = res as { status?: string } | undefined;
      return {
        action: 'sync.retry',
        summary: `${await n.property(r.params.propertyId)}채널 다시 수집 — ${c?.status === 'CONNECTED' ? '정상' : '여전히 오류'}`,
        targetType: 'channel',
        targetId: r.params.id,
      };
    },
  ],
  [
    'POST sync-issues/:id/notify',
    async (r, _res, n) => ({
      action: 'sync.notify',
      summary: `${await n.property(r.params.propertyId)}사장님께 채널 계정 재확인 알림 보냄`,
      targetType: 'channel',
      targetId: r.params.id,
    }),
  ],
  [
    'PATCH inquiries/:id',
    async (r) => ({
      action: 'inquiry.update',
      summary: `도입 문의 ${r.body?.status ? `상태를 '${INQUIRY[r.body.status] ?? r.body.status}'(으)로` : '메모'} 바꿈`,
      targetType: 'inquiry',
      targetId: r.params.id,
    }),
  ],
  [
    'POST admins',
    async (r, res) => ({
      action: 'admin.create',
      summary: `운영자 추가 — ${r.body?.name ?? ''} (${r.body?.loginId ?? ''})`,
      targetType: 'admin',
      targetId: (res as { id?: string } | undefined)?.id,
    }),
  ],
  [
    'POST admins/:id/deactivate',
    async (r, _res, n) => ({
      action: 'admin.deactivate',
      summary: `운영자 ${await n.admin(r.params.id)} 사용 중지`,
      targetType: 'admin',
      targetId: r.params.id,
    }),
  ],
  [
    'POST admins/:id/reset-otp',
    async (r, _res, n) => ({
      action: 'admin.resetOtp',
      summary: `운영자 ${await n.admin(r.params.id)} 2단계 인증·로그인 잠금 풀기`,
      targetType: 'admin',
      targetId: r.params.id,
    }),
  ],
  [
    'POST admins/:id/activate',
    async (r, _res, n) => ({
      action: 'admin.activate',
      summary: `운영자 ${await n.admin(r.params.id)} 다시 사용`,
      targetType: 'admin',
      targetId: r.params.id,
    }),
  ],
  [
    'POST announcements',
    async (_r, res) => {
      const a = res as { propertyCount?: number; target?: string; id?: string } | undefined;
      return {
        action: 'notice.send',
        summary: `공지 보냄 — ${a?.target === 'ALL' ? '전체 ' : ''}업장 ${a?.propertyCount ?? 0}곳`,
        targetType: 'announcement',
        targetId: a?.id,
      };
    },
  ],
];

/**
 * 운영자 활동 기록 — 관리자 API 에서 무언가를 바꾼 요청이 성공하면 한 줄 남긴다.
 * 기록에 실패해도 요청 결과는 그대로 돌려준다.
 */
@Injectable()
export class AdminAuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AdminAuditInterceptor.name);
  constructor(private readonly prisma: PrismaService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<Req>();
    if (req.method === 'GET') return next.handle();
    const path = (req.route?.path ?? '').replace(/^.*\/admin\//, '');
    const rule = RULES.find(([k]) => k === `${req.method} ${path}`)?.[1];
    if (!rule) return next.handle();
    return next.handle().pipe(
      mergeMap((result) =>
        from(
          this.record(req, rule, result).then(
            () => result,
            (e: unknown) => {
              this.logger.warn(`활동 기록 실패: ${(e as Error).message}`);
              return result;
            },
          ),
        ),
      ),
    );
  }

  private async record(req: Req, rule: Rule, result: unknown) {
    const names: Names = {
      property: async (id) => {
        if (!id) return '';
        const p = await this.prisma.property.findUnique({ where: { id }, select: { name: true } });
        return p ? `${p.name} ` : '';
      },
      admin: async (id) => {
        if (!id) return '';
        const a = await this.prisma.adminUser.findUnique({ where: { id }, select: { name: true } });
        return a?.name ?? '';
      },
    };
    // 채널 다시 수집 · 알림은 경로에 업장이 없어 연결에서 찾는다
    if (req.params.id && path(req).startsWith('sync-issues')) {
      const c = await this.prisma.channelConnection.findUnique({
        where: { id: req.params.id },
        select: { propertyId: true, channel: true },
      });
      if (c) req.params.propertyId = c.propertyId;
      const entry = await rule(req, result, names);
      if (!entry) return;
      if (c) entry.summary = entry.summary.replace('채널', `${CHANNEL_CATALOG[c.channel].name} `);
      return this.save(req, entry);
    }
    const entry = await rule(req, result, names);
    if (entry) await this.save(req, entry);
  }

  private save(req: Req, e: Entry) {
    return this.prisma.adminAuditLog.create({
      data: {
        adminId: req.admin?.id ?? null,
        action: e.action,
        summary: e.summary.replace(/\s+/g, ' ').trim().slice(0, 300),
        targetType: e.targetType ?? null,
        targetId: e.targetId ?? null,
      },
    });
  }
}

const path = (req: Req) => (req.route?.path ?? '').replace(/^.*\/admin\//, '');
