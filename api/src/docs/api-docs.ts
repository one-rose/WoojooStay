import { Logger, type INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';

/**
 * Swagger 정리 — 주소 모양으로 분류를 붙이고 순서를 정한다 (컨트롤러 @ApiTags 는 무시).
 * 새 API 가 RULES 어디에도 안 맞으면 '분류 안 됨' 으로 보이고 서버 시작 때 경고.
 */

type Tag = { name: string };

/** 설명서에 보이는 순서 그대로 */
export const TAGS = {
  health: { name: '서버 상태' },
  auth: { name: '회원 · 로그인' },
  me: { name: '내 계정' },
  notify: { name: '알림' },
  app: { name: '앱 전용' },
  property: { name: '업장' },
  members: { name: '직원 초대 · 권한' },
  home: { name: '홈 · 여러 업장' },
  reviews: { name: '리뷰 · AI 답글' },
  channels: { name: '예약 채널 연동' },
  ledger: { name: '매출장부' },
  expenses: { name: '지출 · 영수증 · 발주' },
  ops: { name: '객실 · 현장 업무' },
  staff: { name: '직원 · 근무표' },
  clock: { name: '출퇴근' },
  payroll: { name: '급여 · 근로계약서' },
  billing: { name: '구독 · 결제' },
  adminAuth: { name: '운영자 로그인 · 2단계 인증' },
  adminHome: { name: '운영자 대시보드' },
  adminProps: { name: '운영자 업장 지원' },
  adminUsers: { name: '운영자 회원 · 결제' },
  adminPilot: { name: '운영자 실증 사업' },
  adminComms: { name: '운영자 문의 · 공지' },
  adminLogs: { name: '운영자 기록' },
  adminAccounts: { name: '운영자 계정' },
  public: { name: '랜딩 문의 접수' },
  none: { name: '분류 안 됨' },
} satisfies Record<string, Tag>;
type TagKey = keyof typeof TAGS;

/** 위에서부터 처음 맞는 줄 — 주소는 /api/v1 뒤 부분, {x} 는 아무 값 */
const RULES: [method: string, path: RegExp, tag: TagKey][] = [
  ['*', /^\/health$/, 'health'],
  // 운영자
  ['*', /^\/admin\/auth\//, 'adminAuth'],
  ['*', /^\/admin\/(dashboard|overview|attention)$/, 'adminHome'],
  ['*', /^\/admin\/(properties|sync-issues)(\/|$)(?!.*pilot-survey)/, 'adminProps'],
  ['*', /^\/admin\/(users|billing)$/, 'adminUsers'],
  ['*', /^\/admin\/(pilot$|properties\/\{id\}\/pilot-survey$)/, 'adminPilot'],
  ['*', /^\/admin\/(inquiries|announcements)(\/|$)/, 'adminComms'],
  ['*', /^\/admin\/(audit|sms|errors)(\/|$)/, 'adminLogs'],
  ['*', /^\/admin\/admins(\/|$)/, 'adminAccounts'],
  // 앱 · 회원
  ['*', /^\/(devices|app\/config|auth\/web-handoff)/, 'app'],
  ['*', /^\/auth\/(me|withdraw)(\/|$)/, 'me'],
  ['*', /^\/auth\//, 'auth'],
  ['*', /^\/notifications/, 'notify'],
  ['*', /\/notification-settings$/, 'notify'],
  // 업장
  ['*', /^\/biz-no\//, 'property'],
  ['*', /^\/properties(\/\{propertyId\})?$/, 'property'],
  ['*', /\/(members|invitations)(\/|$)|^\/portfolio\/(people|invitations)/, 'members'],
  ['*', /\/dashboard$|^\/portfolio(\/report)?$/, 'home'],
  ['*', /\/(reviews|reply-settings)(\/|$)|^\/portfolio\/reviews$/, 'reviews'],
  ['*', /\/channels(\/|$)/, 'channels'],
  ['*', /\/ledger(\/|$)/, 'ledger'],
  ['*', /\/(expenses|receipts|orders)(\/|$)/, 'expenses'],
  ['*', /\/(ops|rooms|ops-notes)(\/|$)/, 'ops'],
  ['*', /\/staff\/(payroll|employees\/\{id\}\/contract)|^\/contracts\//, 'payroll'],
  ['*', /\/staff\/(me|attendance|clock|clock-requests)(\/|$)|\/clock-qr(\/|$)/, 'clock'],
  ['*', /\/staff(\/|$)/, 'staff'],
  ['*', /^\/plans$|\/(billing|subscriptions|payment-method)(\/|$)/, 'billing'],
  ['POST', /^\/inquiries$/, 'public'],
];

/** 컨트롤러에 @ApiOperation 이 없는 API 의 한 줄 설명 */
const SUMMARIES: Record<string, string> = {
  'GET /health': '서버 · DB 가 살아 있는지',
  'POST /auth/logout': '로그아웃 — 리프레시 토큰을 지운다',
  'GET /notifications': '내 알림 목록 (최근 순)',
  'POST /notifications/read-all': '알림 모두 읽음',
  'POST /notifications/{id}/read': '알림 하나 읽음',
  'PATCH /properties/{propertyId}': '업장 정보 고치기 (사장님)',
  'PATCH /properties/{propertyId}/members/{memberId}': '구성원 권한 바꾸기 (매니저 · 직원)',
  'DELETE /properties/{propertyId}/members/{memberId}': '구성원 내보내기',
  'GET /properties/{propertyId}/reviews/{reviewId}': '리뷰 한 건 (답글 초안 포함)',
  'GET /admin/auth/me': '로그인한 운영자 정보',
  'POST /admin/auth/otp/enable': '2단계 인증 켜기 — 인증 앱 6자리 확인',
  'POST /admin/auth/otp/disable': '2단계 인증 끄기 — 비밀번호 + 인증 코드',
  'GET /admin/announcements': '보낸 공지 목록',
  'GET /admin/properties/{id}/usage': '업장 사용량 — 최근 접속 · 기능별 사용',
  'GET /admin/properties/{id}': '업장 상세 — 구독 · 구성원 · 채널 · 메모',
  'GET /admin/inquiries': '도입 문의 목록',
  'POST /admin/errors/{id}/resolve': '서버 오류를 해결로 표시 (다시 나면 다시 올라온다)',
  'GET /admin/admins': '운영자 목록',
  'POST /admin/admins/{id}/deactivate': '운영자 사용 중지 (최고 관리자)',
  'POST /admin/admins/{id}/activate': '운영자 다시 사용 (최고 관리자)',
  'GET /contracts/{token}': '근로계약서 보기 — 문자로 받은 서명 링크 (로그인 없음)',
  'POST /contracts/{token}/sign': '근로계약서 서명 (로그인 없음)',
  'POST /properties/{propertyId}/expenses': '지출 직접 등록',
  'PUT /properties/{propertyId}/expenses/{id}': '지출 고치기',
  'DELETE /properties/{propertyId}/expenses/{id}': '지출 지우기',
  'GET /properties/{propertyId}/receipts/{id}/file': '영수증 사진 파일',
  'PUT /properties/{propertyId}/rooms/{roomId}': '객실 정보 고치기 (이름 · 층 · 유형)',
  'DELETE /properties/{propertyId}/rooms/{roomId}': '객실 지우기',
  'PATCH /properties/{propertyId}/ops-notes/{noteId}/pin': '공지 맨 위 고정 · 풀기',
  'DELETE /properties/{propertyId}/ops-notes/{noteId}': '인수인계 · 공지 지우기',
};

const PREFIX = '/api/v1';

/** 괄호 밖의 첫 ' — ' 에서 자른다 */
export function splitSummary(text: string): [string, string] | null {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && text.startsWith(' — ', i)) return [text.slice(0, i), text.slice(i + 3)];
  }
  return null;
}
const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

/** 분류 · 순서 · 설명을 다시 붙인다. 안 맞은 API 목록을 돌려준다 */
export function organizeDocs(doc: OpenAPIObject): string[] {
  const unmatched: string[] = [];
  const order = Object.keys(TAGS) as TagKey[];
  const paths = Object.entries(doc.paths).map(([path, item]) => {
    const short = path.startsWith(PREFIX) ? path.slice(PREFIX.length) : path;
    let first = order.length;
    for (const m of METHODS) {
      const op = item[m];
      if (!op) continue;
      const M = m.toUpperCase();
      const rule = RULES.find(([rm, re]) => (rm === '*' || rm === M) && re.test(short));
      const key: TagKey = rule?.[2] ?? 'none';
      if (!rule) unmatched.push(`${M} ${short}`);
      op.tags = [TAGS[key].name];
      op.summary ||= SUMMARIES[`${M} ${short}`];
      // 목록에는 짧게 — ' — ' 뒤 설명은 펼쳤을 때 보이게 옮긴다
      const cut = splitSummary(op.summary ?? '');
      if (cut) {
        op.summary = cut[0];
        op.description = [cut[1], op.description].filter(Boolean).join('\n\n');
      }
      first = Math.min(first, order.indexOf(key));
    }
    return { path, item, first };
  });
  // 분류 순서대로, 같은 분류 안에서는 원래(코드) 순서
  paths.sort((a, b) => a.first - b.first);
  doc.paths = Object.fromEntries(paths.map((p) => [p.path, p.item]));
  const used = new Set(paths.flatMap((p) => METHODS.flatMap((m) => p.item[m]?.tags ?? [])));
  doc.tags = Object.values(TAGS)
    .filter((t) => used.has(t.name))
    .map((t) => ({ name: t.name }));
  return unmatched;
}

export function setupApiDocs(app: INestApplication, version: string) {
  const config = new DocumentBuilder()
    .setTitle('우주스테이 API')
    .setVersion(version)
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })
    .build();
  SwaggerModule.setup(
    'api/docs',
    app,
    () => {
      const doc = SwaggerModule.createDocument(app, config);
      const unmatched = organizeDocs(doc);
      if (unmatched.length)
        new Logger('ApiDocs').warn(`설명서 분류가 없는 API ${unmatched.length}개: ${unmatched.join(', ')}`);
      return doc;
    },
    {
      customSiteTitle: '우주스테이 API',
      swaggerOptions: { docExpansion: 'none', filter: true, persistAuthorization: true },
    },
  );
}
