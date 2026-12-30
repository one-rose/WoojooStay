import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Errors } from './common/errors/app-error.js';
import { ErrorRecorder } from './common/errors/error-recorder.js';
import { AppExceptionFilter } from './common/errors/prisma-exception.filter.js';
import { validationMessage } from './common/validation/messages.js';
import type { Env } from './config/env.js';
import { PrismaService } from './prisma/prisma.service.js';

/** main.ts 와 e2e 테스트가 같은 설정을 쓰도록 */
export function setupApp(app: INestApplication) {
  const config = app.get(ConfigService<Env, true>);
  app.setGlobalPrefix('api/v1', { exclude: ['health'] });
  securityHeaders(app, config.get('NODE_ENV', { infer: true }) === 'production');
  app.enableCors({ origin: config.get('WEB_ORIGIN', { infer: true }).split(','), credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      stopAtFirstError: true,
      // 영어 기본 메시지 · enum 목록 · 필드명을 그대로 보여 주지 않는다 → { errorCode: 'VALIDATION', message: 한국어 한 줄 }
      exceptionFactory: (errors) => Errors.validation(validationMessage(errors)),
    }),
  );
  app.useGlobalFilters(new AppExceptionFilter(app.getHttpAdapter(), new ErrorRecorder(app.get(PrismaService))));
  app.enableShutdownHooks();
  return app;
}

/**
 * 보안 헤더 — 취약점 점검에서 기본으로 보는 항목들.
 * API 응답은 개인정보가 섞여 있어 브라우저·중간 캐시에 남기지 않는다(no-store).
 */
function securityHeaders(app: INestApplication, production: boolean) {
  const http = app.getHttpAdapter().getInstance() as {
    disable?: (k: string) => void;
    use: (fn: (req: unknown, res: { setHeader: (k: string, v: string) => void }, next: () => void) => void) => void;
  };
  http.disable?.('x-powered-by');
  http.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cache-Control', 'no-store');
    if (production) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });
}
