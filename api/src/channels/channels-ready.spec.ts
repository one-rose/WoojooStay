import { describe, expect, it } from 'vitest';
import { ChannelsService } from './channels.service.js';

/** 운영에서 예시 채널 연결로 가짜 리뷰·예약이 실제 업장에 들어가지 않게 */
const make = (env: Record<string, string | undefined>, sample: boolean) => {
  const config = { get: (k: string) => env[k] };
  const connector = { sample };
  // ready · connect 앞부분만 쓰므로 나머지 의존성은 비워 둔다
  return new ChannelsService(
    {} as never,
    connector as never,
    {} as never,
    {} as never,
    {} as never,
    { sample } as never,
    {} as never,
    config as never,
  );
};

describe('채널 연결 준비 여부', () => {
  it('개발 · 시험에서는 예시 연결을 쓴다', () => {
    expect(make({ NODE_ENV: 'development' }, true).ready).toBe(true);
    expect(make({ NODE_ENV: 'test' }, true).ready).toBe(true);
  });
  it('운영에서는 예시 연결을 막는다 (SAMPLE_CHANNELS=true 인 시연 서버만 허용)', () => {
    expect(make({ NODE_ENV: 'production' }, true).ready).toBe(false);
    expect(make({ NODE_ENV: 'production', SAMPLE_CHANNELS: 'true' }, true).ready).toBe(true);
  });
  it('실제 연결이면 운영에서도 쓴다', () => {
    expect(make({ NODE_ENV: 'production' }, false).ready).toBe(true);
  });
  it('막혀 있으면 연결 요청이 준비 중 오류로 끝난다', async () => {
    const s = make({ NODE_ENV: 'production' }, true);
    const err = await s
      .connect('p', 'YANOLJA', { loginId: 'a', password: 'b', consent: true } as never)
      .catch((e: { getResponse(): unknown }) => e);
    expect((err as { getResponse(): unknown }).getResponse()).toMatchObject({
      errorCode: 'CHANNEL_NOT_READY',
      statusCode: 409,
    });
  });
});
