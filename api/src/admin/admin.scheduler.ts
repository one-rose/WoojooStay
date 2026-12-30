import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AdminService } from './admin.service.js';

/** 매일 새벽 4시(KST) — 보관 기간이 지난 문의 · 휴대폰 인증 기록 삭제 (개인정보 처리방침 2번) */
@Injectable()
export class AdminScheduler {
  private readonly logger = new Logger('Admin');

  constructor(private readonly admin: AdminService) {}

  @Cron('0 4 * * *', { timeZone: 'Asia/Seoul' })
  async purge() {
    const n = await this.admin.purgeOldInquiries();
    if (n) this.logger.log(`보관 기간이 지난 문의 ${n}건 삭제`);
    const v = await this.admin.purgeOldVerifications();
    if (v) this.logger.log(`30일 지난 휴대폰 인증 기록 ${v}건 삭제`);
    const o = await this.admin.purgeOpsLogs();
    if (o) this.logger.log(`90일 지난 문자 발송·해결한 오류 기록 ${o}건 삭제`);
  }
}
