import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
});
