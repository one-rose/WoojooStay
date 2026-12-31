import type { OpenAPIObject } from '@nestjs/swagger';
import { describe, expect, it } from 'vitest';
import { organizeDocs, splitSummary, TAGS } from './api-docs.js';

const op = () => ({ responses: {}, tags: ['예전 분류'] });
const doc = (paths: string[]): OpenAPIObject =>
  ({
    openapi: '3.0.0',
    info: { title: '', version: '' },
    paths: Object.fromEntries(paths.map((p) => [p.split(' ')[1], { [p.split(' ')[0].toLowerCase()]: op() }])),
  }) as OpenAPIObject;

describe('API 설명서 분류', () => {
  it('주소 모양으로 분류를 붙이고 번호 순서로 늘어놓는다', () => {
    const d = doc([
      'GET /api/v1/admin/sms',
      'POST /api/v1/properties/{propertyId}/staff/payroll/{month}/send',
      'POST /api/v1/properties/{propertyId}/staff/attendance/clock',
      'GET /api/v1/properties/{propertyId}/staff',
      'PUT /api/v1/admin/properties/{id}/pilot-survey',
      'POST /api/v1/auth/login',
      'GET /health',
    ]);
    expect(organizeDocs(d)).toEqual([]);
    const tagOf = (p: string) => Object.values(d.paths[p])[0].tags[0];
    expect(tagOf('/api/v1/admin/sms')).toBe(TAGS.adminLogs.name);
    expect(tagOf('/api/v1/properties/{propertyId}/staff/payroll/{month}/send')).toBe(TAGS.payroll.name);
    expect(tagOf('/api/v1/properties/{propertyId}/staff/attendance/clock')).toBe(TAGS.clock.name);
    expect(tagOf('/api/v1/properties/{propertyId}/staff')).toBe(TAGS.staff.name);
    expect(tagOf('/api/v1/admin/properties/{id}/pilot-survey')).toBe(TAGS.adminPilot.name);
    expect(Object.keys(d.paths)[0]).toBe('/health');
    expect(d.tags?.map((t) => t.name)).toEqual(
      [TAGS.health, TAGS.auth, TAGS.staff, TAGS.clock, TAGS.payroll, TAGS.adminProps, TAGS.adminPilot, TAGS.adminLogs]
        .filter((t) => t !== TAGS.adminProps)
        .map((t) => t.name),
    );
  });

  it('맞는 분류가 없으면 99 로 보내고 알려 준다', () => {
    const d = doc(['GET /api/v1/새로운/것']);
    expect(organizeDocs(d)).toEqual(['GET /새로운/것']);
    expect(Object.values(d.paths['/api/v1/새로운/것'])[0].tags[0]).toBe(TAGS.none.name);
  });

  it('긴 설명은 괄호 밖의 첫 — 에서 잘라 펼친 화면으로 옮긴다', () => {
    expect(splitSummary('출근 QR 내용 (인쇄용 — 고정)')).toBeNull();
    expect(splitSummary('퇴근 되돌리기 — 직원 본인, 5분 안')).toEqual(['퇴근 되돌리기', '직원 본인, 5분 안']);
  });
});
