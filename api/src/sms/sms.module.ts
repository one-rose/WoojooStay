import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { AligoSmsSender, ConsoleSmsSender, SmsSender, SolapiSmsSender } from './sms-sender.js';
import { SmsQuota } from './sms-quota.js';

/** 솔라피 키가 있으면 솔라피(채널·템플릿 id 가 있으면 알림톡 먼저), 알리고 키가 있으면 알리고, 아니면 로그만 (테스트는 ConsoleSmsSender 의 outbox 를 읽는다) */
@Global()
@Module({
  providers: [
    ConsoleSmsSender,
    SmsQuota,
    {
      provide: SmsSender,
      inject: [ConfigService, ConsoleSmsSender],
      useFactory: (config: ConfigService<Env, true>, console: ConsoleSmsSender) => {
        const sender = config.get('SMS_SENDER', { infer: true });
        if (!sender) return console;
        const solapiKey = config.get('SOLAPI_API_KEY', { infer: true });
        const solapiSecret = config.get('SOLAPI_API_SECRET', { infer: true });
        if (solapiKey && solapiSecret)
          return new SolapiSmsSender({
            apiKey: solapiKey,
            apiSecret: solapiSecret,
            sender,
            pfId: config.get('SOLAPI_KAKAO_PF_ID', { infer: true }),
            templates: {
              VERIFY: config.get('SOLAPI_TPL_VERIFY', { infer: true }),
              INVITE: config.get('SOLAPI_TPL_INVITE', { infer: true }),
              CONTRACT: config.get('SOLAPI_TPL_CONTRACT', { infer: true }),
              PAYROLL: config.get('SOLAPI_TPL_PAYROLL', { infer: true }),
            },
          });
        const apiKey = config.get('ALIGO_API_KEY', { infer: true });
        const userId = config.get('ALIGO_USER_ID', { infer: true });
        if (!apiKey || !userId) return console;
        return new AligoSmsSender({
          apiKey,
          userId,
          sender,
          testMode: config.get('NODE_ENV', { infer: true }) !== 'production',
        });
      },
    },
  ],
  exports: [SmsSender, ConsoleSmsSender, SmsQuota],
})
export class SmsModule {}
