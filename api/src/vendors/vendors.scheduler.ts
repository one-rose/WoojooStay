import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { VendorsService } from './vendors.service.js';

/** 매일 아침 6시 — 오늘이 지급일인 고정비를 지출로 넣는다 */
@Injectable()
export class VendorsScheduler {
  private readonly logger = new Logger('FixedCost');
  constructor(private readonly vendors: VendorsService) {}

  @Cron('0 6 * * *', { timeZone: 'Asia/Seoul' })
  async run() {
    try {
      const r = await this.vendors.postFixedDue();
      if (r.posted) this.logger.log(`고정비 ${r.posted}건을 지출로 넣었어요`);
    } catch (e) {
      this.logger.warn(`고정비 등록 실패: ${(e as Error).message}`);
    }
  }
}
