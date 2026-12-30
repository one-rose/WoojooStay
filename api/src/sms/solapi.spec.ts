import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kakaoTemplate, kakaoText } from './kakao-templates.js';
import { SolapiSmsSender } from './sms-sender.js';

describe('솔라피 문자', () => {
  let server: Server;
  let url = '';
  const got: { auth?: string; body?: unknown }[] = [];
  let reply: { status: number; body: unknown } = { status: 200, body: { statusCode: '2000' } };

  beforeAll(async () => {
    server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        got.push({ auth: req.headers.authorization, body: JSON.parse(raw) });
        res.writeHead(reply.status, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body));
      });
    });
    await new Promise<void>((r) => server.listen(0, r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/send`;
  });
  afterAll(() => server.close());

  const sms = () => new SolapiSmsSender({ apiKey: 'KEY', apiSecret: 'SECRET', sender: '010-1234-5678' }, url);

  it('서명은 HMAC-SHA256(시크릿, 날짜+솔트)', () => {
    const h = sms().authHeader('2026-12-29T00:00:00.000Z', 'abc');
    const sig = createHmac('sha256', 'SECRET').update('2026-12-29T00:00:00.000Zabc').digest('hex');
    expect(h).toBe(`HMAC-SHA256 apiKey=KEY, date=2026-12-29T00:00:00.000Z, salt=abc, signature=${sig}`);
  });

  it('번호의 - 를 빼고 보낸다', async () => {
    await sms().send('010-9999-0000', '[우주스테이] 인증번호 123456');
    expect(got.at(-1)?.body).toEqual({
      message: { to: '01099990000', from: '01012345678', text: '[우주스테이] 인증번호 123456' },
    });
    expect(got.at(-1)?.auth).toMatch(/^HMAC-SHA256 apiKey=KEY, date=.+, salt=[0-9a-f]{32}, signature=[0-9a-f]{64}$/);
  });

  it('실패 응답이면 오류를 낸다', async () => {
    reply = { status: 400, body: { errorCode: 'ValidationError', errorMessage: '발신번호 미등록' } };
    await expect(sms().send('01099990000', 'x')).rejects.toThrow('발신번호 미등록');
    reply = { status: 200, body: { statusCode: '3059', statusMessage: '수신거부' } };
    await expect(sms().send('01099990000', 'x')).rejects.toThrow('수신거부');
  });

  it('알림톡 — 채널·템플릿 id 가 있으면 ATA 로, 변수는 #{이름} 꼴, 실패 시 문자로 대신 보내게 from 포함', async () => {
    reply = { status: 200, body: { statusCode: '2000' } };
    const kakaoSms = new SolapiSmsSender(
      { apiKey: 'KEY', apiSecret: 'SECRET', sender: '010-1234-5678', pfId: 'PF1', templates: { INVITE: 'TPL_INV' } },
      url,
    );
    const msg = kakaoText('INVITE', { 업장: '오르빗 을지로', 토큰: 'abc' }, 'https://stay.example');
    await kakaoSms.send('010-9999-0000', msg.text, msg.kakao);
    expect(got.at(-1)?.body).toEqual({
      message: {
        to: '01099990000',
        from: '01012345678',
        type: 'ATA',
        kakaoOptions: {
          pfId: 'PF1',
          templateId: 'TPL_INV',
          variables: { '#{업장}': '오르빗 을지로', '#{토큰}': 'abc' },
          disableSms: false,
        },
      },
    });
    // 템플릿 id 가 없는 종류는 그냥 문자
    const v = kakaoText('VERIFY', { 인증번호: '123456' }, '');
    await kakaoSms.send('01099990000', v.text, v.kakao);
    expect(got.at(-1)?.body).toEqual({
      message: {
        to: '01099990000',
        from: '01012345678',
        text: '[우주스테이] 인증번호 123456 (3분 안에 입력해 주세요)',
      },
    });
  });

  it('문자 글 = 템플릿 원문에 변수를 넣은 것 (카카오 심사 글과 똑같아야 대체 문자도 같다)', () => {
    const { text } = kakaoText('INVITE', { 업장: 'A호텔', 토큰: 't1' }, 'https://w');
    expect(text).toBe('[우주스테이] A호텔에서 초대했어요. 7일 안에 가입해 주세요: https://w/app/invite?token=t1');
    expect(kakaoTemplate('PAYROLL', '')).toContain('#{지급}');
    expect(() => kakaoText('VERIFY', {}, '')).toThrow('알림톡 변수 없음');
  });
});
