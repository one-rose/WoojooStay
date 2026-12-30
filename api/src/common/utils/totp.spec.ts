import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, totpCode, verifyTotp } from './totp.js';

describe('totp (인증 앱 6자리)', () => {
  // RFC 6238 부록 B 시험값 (SHA-1, 비밀값 "12345678901234567890")
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  it('RFC 시험값과 같다', () => {
    expect(totpCode(secret, 59_000)).toBe('287082');
    expect(totpCode(secret, 1_111_111_109_000)).toBe('081804');
    expect(totpCode(secret, 2_000_000_000_000)).toBe('279037');
  });
  it('base32 를 오가도 같다', () => {
    expect(base32Decode(secret).toString()).toBe('12345678901234567890');
  });
  it('앞뒤 30초는 봐 주고 그 밖은 막는다', () => {
    const t = 1_700_000_000_000;
    expect(verifyTotp(secret, totpCode(secret, t - 30_000), t)).toBe(true);
    expect(verifyTotp(secret, totpCode(secret, t - 90_000), t)).toBe(false);
    expect(verifyTotp(secret, 'abc', t)).toBe(false);
  });
});
