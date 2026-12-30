import { Logger } from '@nestjs/common';
import { sha256 } from '../utils/crypto.js';
import type { PrismaService } from '../../prisma/prisma.service.js';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const NUM = /\d{3,}/g;

/** 요청 주소에서 개인정보·id 를 빼고 묶음 기준이 되는 경로만 남긴다 */
export function routeKey(path: string): string {
  return path.split('?')[0].replace(UUID, ':id').replace(NUM, ':n').slice(0, 200);
}

/**
 * 서버 오류(500)를 DB 에 묶어서 남긴다 — 같은 경로·같은 오류는 한 줄에 횟수만 올린다.
 * 요청 내용(본문·쿼리)은 개인정보가 섞일 수 있어 남기지 않는다. 기록이 실패해도 응답에는 영향 없음.
 */
export class ErrorRecorder {
  private readonly logger = new Logger('ErrorRecorder');

  constructor(private readonly prisma: PrismaService) {}

  async record(method: string, path: string, err: unknown): Promise<void> {
    try {
      const e = err instanceof Error ? err : new Error(String(err));
      const route = routeKey(path);
      const message =
        e.message
          .split('\n')
          .find((l) => l.trim())
          ?.slice(0, 300) ?? '(내용 없음)';
      const fingerprint = sha256(`${method} ${route} ${e.name} ${message.replace(UUID, ':id').replace(NUM, ':n')}`);
      const stack = e.stack?.split('\n').slice(0, 12).join('\n').slice(0, 4000) ?? null;
      const now = new Date();
      await this.prisma.errorIssue.upsert({
        where: { fingerprint },
        create: { fingerprint, method, path: route, name: e.name, message, stack },
        // 해결로 표시했던 오류가 다시 나면 목록에 다시 올린다
        update: { count: { increment: 1 }, lastAt: now, resolvedAt: null, stack },
      });
    } catch (e) {
      this.logger.warn(`오류 기록 실패: ${(e as Error).message}`);
    }
  }
}
