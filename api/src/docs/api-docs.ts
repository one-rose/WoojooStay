import { Logger, type INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';

/**
 * API 설명서(Swagger) 정리 — 주소 모양으로 분류를 다시 붙이고, 화면에 나오는 순서를 정한다.
 * 컨트롤러의 @ApiTags 는 쓰지 않는다 (한 컨트롤러에 여러 분류가 섞여 있어서). 새 API 를 만들면 아래 RULES 에 맞는 줄이 있는지 본다 —
 * 어디에도 안 맞으면 '99 분류 안 됨' 으로 보이고 서버 시작 때 경고가 나온다.
 */

type Tag = { name: string; description: string };
const T = (name: string, who: string, login: string, more = ''): Tag => ({
  name,
  description: `누가 써요: ${who} · 로그인: ${login}${more ? ` — ${more}` : ''}`,
});

/** 설명서에 보이는 순서 그대로 */
export const TAGS = {
  health: T('00 서버 상태', '서버 감시', '필요 없음'),
  auth: T(
    '01 회원 · 로그인 · 가입',
    '사장님 · 직원 앱 · 우주밸리',
    '대부분 필요 없음',
    '휴대폰 인증 → 가입 → 로그인 → 토큰',
  ),
  me: T('02 내 계정', '로그인한 누구나', '필요', '내 정보 · 광고 수신 · 탈퇴'),
  notify: T('03 알림 · 알림 설정', '사장님 · 매니저', '필요'),
  app: T('04 앱 전용 (푸시 · 설정 · 화면 넘기기)', '휴대폰 앱', '설정 조회만 필요 없음'),
  property: T('10 업장 등록 · 정보', '사장님', '필요'),
  members: T('11 직원 초대 · 권한', '사장님 · 매니저', '필요 (초대 링크 보기는 없음)'),
  home: T('12 홈 · 여러 업장 현황', '사장님 · 매니저', '필요'),
  reviews: T('13 리뷰 · AI 답글', '사장님 · 매니저', '필요'),
  channels: T('14 예약 채널 연동', '사장님', '필요'),
  ledger: T('15 매출장부', '사장님 · 매니저', '필요'),
  expenses: T('16 지출 · 영수증 · 발주', '사장님 · 매니저 (발주 요청은 직원도)', '필요'),
  ops: T('17 객실 · 현장 업무', '사장님 · 매니저 · 직원', '필요'),
  staff: T('18 직원 관리 · 근무표', '사장님 · 매니저', '필요'),
  clock: T('19 출퇴근 · 직원 본인 화면', '직원 · 사장님 · 매니저', '필요'),
  payroll: T('20 급여 · 근로계약서', '사장님 (서명은 직원이 링크로)', '필요 (계약서 서명 링크는 없음)'),
  billing: T('21 구독 · 결제', '사장님', '상품 보기만 필요 없음'),
  adminAuth: T('30 운영자 로그인 · 2단계 인증', '운영자', '로그인 빼고 필요 (운영자 토큰)'),
  adminHome: T('31 운영자 · 대시보드', '운영자', '운영자 토큰'),
  adminProps: T('32 운영자 · 업장 지원', '운영자', '운영자 토큰', '업장 목록 · 담당 · 메모 · 수집 오류'),
  adminUsers: T('33 운영자 · 회원 · 결제', '운영자', '운영자 토큰'),
  adminPilot: T('34 운영자 · 실증 사업', '운영자', '운영자 토큰'),
  adminComms: T('35 운영자 · 문의 · 공지', '운영자', '운영자 토큰'),
  adminLogs: T('36 운영자 · 기록 (활동 · 문자 · 오류)', '운영자', '운영자 토큰'),
  adminAccounts: T('37 운영자 계정 관리', '최고 관리자', '운영자 토큰'),
  public: T('40 랜딩 (문의 접수)', '홈페이지 방문자', '필요 없음'),
  none: T('99 분류 안 됨', '—', '—', 'api-docs.ts 의 RULES 에 줄을 추가해 주세요'),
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
      first = Math.min(first, order.indexOf(key));
    }
    return { path, item, first };
  });
  // 분류 순서대로, 같은 분류 안에서는 원래(코드) 순서
  paths.sort((a, b) => a.first - b.first);
  doc.paths = Object.fromEntries(paths.map((p) => [p.path, p.item]));
  const used = new Set(paths.flatMap((p) => METHODS.flatMap((m) => p.item[m]?.tags ?? [])));
  doc.tags = Object.values(TAGS).filter((t) => used.has(t.name));
  return unmatched;
}

const DESCRIPTION = `
숙박업 운영 플랫폼 우주스테이의 API 예요. 주소는 모두 \`/api/v1/…\` 로 시작해요.

**써 보는 순서**
1. \`01 회원 · 로그인 · 가입\` → \`POST /auth/login\` 으로 \`accessToken\` 받기 (운영자는 \`30\` 의 \`POST /admin/auth/login\`)
2. 오른쪽 위 **Authorize** 에 토큰 붙여 넣기 — 이후 요청에 자동으로 붙어요
3. 업장 API 는 주소의 \`{propertyId}\` 에 \`GET /properties\` 로 받은 업장 id 를 넣어요

**분류 번호** 0x 회원 · 앱 · 1x~2x 사장님 · 직원 화면 · 3x 운영자 · 4x 랜딩
`.trim();

export function setupApiDocs(app: INestApplication, version: string) {
  const config = new DocumentBuilder()
    .setTitle('우주스테이 API')
    .setDescription(DESCRIPTION)
    .setVersion(version)
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: '로그인해서 받은 accessToken' })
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
      swaggerOptions: {
        docExpansion: 'none',
        filter: true,
        persistAuthorization: true,
        displayRequestDuration: true,
        tagsSorter: 'alpha',
        defaultModelsExpandDepth: 0,
      },
    },
  );
}
