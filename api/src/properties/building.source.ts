import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

/**
 * 업장 건물 현황 — 주소로 건축물대장(공공데이터포털 건축HUB)을 받아 온다.
 * 우주밸리 api/src/address/public-data.ts 의 주소 → 지번 코드 · 표제부 · 층별개요 부분만 옮김.
 * 키가 없거나 응답이 없으면 상태만 돌려준다. 값을 지어내지 않는다.
 */

/** 건축물대장 표제부 (주건축물) */
export interface BuildingTitle {
  name: string | null;
  mainPurpose: string | null;
  etcPurpose: string | null;
  floorsAbove: number | null;
  floorsBelow: number | null;
  totalAreaM2: number | null;
  /** 사용승인일 YYYY-MM-DD */
  approvedAt: string | null;
  structure: string | null;
  elevators: number | null;
  parking: number | null;
}

/** 층별개요 한 줄 — no: 지상 +, 지하 − (객실 층과 맞추는 데 쓴다) */
export interface BuildingFloor {
  no: number;
  label: string;
  purpose: string;
  areaM2: number | null;
  lodging: boolean;
}

/** ok: 받음 · none: 이 지번에 등록된 건물 없음 · error: 주소를 못 찾음 · 서버 응답 없음 · off: 키가 없음 */
export type BuildingStatus = 'ok' | 'none' | 'error' | 'off';

export interface BuildingLookup {
  status: BuildingStatus;
  /** 찾은 주소 (도로명) — 못 찾으면 null */
  roadAddress: string | null;
  title: BuildingTitle | null;
  floors: BuildingFloor[];
}

export abstract class BuildingSource {
  abstract lookup(address: string): Promise<BuildingLookup>;
}

interface Resolved {
  roadAddr: string;
  sigunguCd: string;
  bjdongCd: string;
  bun: string;
  ji: string;
  platGbCd: '0' | '1';
}

const HUB = 'https://apis.data.go.kr/1613000/BldRgstHubService';
const JUSO = 'https://business.juso.go.kr/addrlink/addrLinkApi.do';

const num = (v: unknown) =>
  v === undefined || v === null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null;
const txt = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const clean = (s: string) =>
  (s || '')
    .replace(/[%=><]/g, '')
    .trim()
    .replace(/\s+/g, ' ');

/** 표제부 한 줄 → BuildingTitle */
export function toTitle(main: Record<string, unknown>): BuildingTitle {
  const sum = (...ks: string[]) => {
    const vs = ks.map((k) => num(main[k])).filter((v): v is number => v != null);
    return vs.length ? vs.reduce((a, b) => a + b, 0) : null;
  };
  const d = txt(main.useAprDay).replace(/\D/g, '');
  return {
    name: txt(main.bldNm) || null,
    mainPurpose: txt(main.mainPurpsCdNm) || null,
    etcPurpose: txt(main.etcPurps) || null,
    floorsAbove: num(main.grndFlrCnt),
    floorsBelow: num(main.ugrndFlrCnt),
    totalAreaM2: num(main.totArea),
    approvedAt: d.length >= 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : null,
    structure: txt(main.strctCdNm) || null,
    elevators: sum('rideUseElvtCnt', 'emgenUseElvtCnt'),
    parking: sum('indrMechUtcnt', 'oudrMechUtcnt', 'indrAutoUtcnt', 'oudrAutoUtcnt'),
  };
}

/** 층별개요 → 주건축물(동이 여럿이면 가장 큰 동)만, 지하 → 지상 순 */
export function toFloors(items: Record<string, unknown>[]): BuildingFloor[] {
  const main = items.filter((i) => (txt(i.mainAtchGbCd) || '0') === '0');
  const byDong = new Map<string, Record<string, unknown>[]>();
  for (const i of main) byDong.set(txt(i.dongNm), [...(byDong.get(txt(i.dongNm)) ?? []), i]);
  const area = (rows: Record<string, unknown>[]) => rows.reduce((s, r) => s + (num(r.area) ?? 0), 0);
  const rows = [...byDong.values()].sort((a, b) => area(b) - area(a))[0] ?? [];
  const under = (r: Record<string, unknown>) => txt(r.flrGbCd) === '10' || /지하/.test(txt(r.flrGbCdNm));
  // 같은 층에 용도가 여러 줄이면 한 줄로 (면적은 더하고 용도는 이어서)
  const merged = new Map<number, BuildingFloor>();
  for (const r of rows) {
    const n = num(r.flrNo) ?? 0;
    const no = under(r) ? -n : n;
    const purpose = [txt(r.mainPurpsCdNm), txt(r.etcPurps)].filter(Boolean).join(', ') || '';
    const prev = merged.get(no);
    if (prev) {
      if (purpose && !prev.purpose.includes(purpose))
        prev.purpose = prev.purpose ? `${prev.purpose} / ${purpose}` : purpose;
      const a = num(r.area);
      if (a != null) prev.areaM2 = (prev.areaM2 ?? 0) + a;
      prev.lodging ||= /숙박|객실|호텔|모텔|여관/.test(purpose);
    } else
      merged.set(no, {
        no,
        label: txt(r.flrNoNm) || (no < 0 ? `지하 ${-no}층` : `${no}층`),
        purpose,
        areaM2: num(r.area),
        lodging: /숙박|객실|호텔|모텔|여관/.test(purpose),
      });
  }
  return [...merged.values()].sort((a, b) => a.no - b.no);
}

@Injectable()
export class PublicBuildingSource extends BuildingSource {
  private readonly log = new Logger('건축물대장');
  constructor(private readonly config: ConfigService<Env, true>) {
    super();
  }

  private get dataKey() {
    return this.config.get('DATA_GO_KR_KEY', { infer: true });
  }

  async lookup(address: string): Promise<BuildingLookup> {
    const empty = { roadAddress: null, title: null, floors: [] };
    const canResolve =
      !!this.config.get('JUSO_API_KEY', { infer: true }) || !!this.config.get('VWORLD_API_KEY', { infer: true });
    if (!this.dataKey || !canResolve) return { status: 'off', ...empty };
    const r = await this.resolve(address);
    if (!r?.sigunguCd || !r.bun) return { status: 'error', ...empty, roadAddress: r?.roadAddr || null };
    const [title, floors] = await Promise.all([this.title(r), this.hub(r, 'getBrFlrOulnInfo', 200)]);
    if (title === undefined) return { status: 'error', ...empty, roadAddress: r.roadAddr || null };
    return {
      status: title ? 'ok' : 'none',
      roadAddress: r.roadAddr || null,
      title,
      floors: floors ? toFloors(floors) : [],
    };
  }

  /** 표제부 → 없으면 총괄표제부. undefined: 서버가 답을 안 줌 · null: 답은 왔는데 건물 없음 */
  private async title(r: Resolved): Promise<BuildingTitle | null | undefined> {
    let answered = false;
    for (const ep of ['getBrTitleInfo', 'getBrRecapTitleInfo']) {
      const items = await this.hub(r, ep, 30);
      if (!items) continue;
      answered = true;
      const byArea = (x: Record<string, unknown>, y: Record<string, unknown>) =>
        (num(y.totArea) ?? 0) - (num(x.totArea) ?? 0);
      const main =
        items.filter((i) => (txt(i.mainAtchGbCd) || '0') === '0').sort(byArea)[0] ?? [...items].sort(byArea)[0];
      if (main) return toTitle(main);
    }
    return answered ? null : undefined;
  }

  /** 건축HUB 한 표 — 가끔 늦거나 XML 오류를 주므로 한 번 더 시도. null: 못 받음 */
  private async hub(r: Resolved, ep: string, rows: number): Promise<Record<string, unknown>[] | null> {
    const pad4 = (v: string) => v.replace(/\D/g, '').padStart(4, '0').slice(-4);
    const params = new URLSearchParams({
      serviceKey: this.dataKey ?? '',
      sigunguCd: r.sigunguCd,
      bjdongCd: r.bjdongCd,
      platGbCd: r.platGbCd,
      bun: pad4(r.bun),
      ji: pad4(r.ji || '0'),
      numOfRows: String(rows),
      pageNo: '1',
      _type: 'json',
    });
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(`${HUB}/${ep}?${params}`, { signal: AbortSignal.timeout(10000) });
        const text = await res.text();
        if (!res.ok || text.trim().startsWith('<')) {
          this.log.warn(`${ep} 응답 이상 (${res.status}): ${text.slice(0, 120)}`);
          await new Promise((ok) => setTimeout(ok, 600));
          continue;
        }
        const raw = (JSON.parse(text) as { response?: { body?: { items?: { item?: unknown } } } }).response?.body?.items
          ?.item;
        return (Array.isArray(raw) ? raw : raw ? [raw] : []) as Record<string, unknown>[];
      } catch (e) {
        this.log.warn(`${ep} 오류: ${(e as Error).message}`);
      }
    }
    return null;
  }

  /** 주소 → 법정동코드 · 번지 (도로명주소 API, 키가 없으면 브이월드) */
  private async resolve(address: string): Promise<Resolved | null> {
    const q = clean(address);
    if (q.length < 2) return null;
    const jusoKey = this.config.get('JUSO_API_KEY', { infer: true });
    if (jusoKey) {
      try {
        const params = new URLSearchParams({
          confmKey: jusoKey,
          currentPage: '1',
          countPerPage: '1',
          keyword: q,
          resultType: 'json',
        });
        const res = await fetch(`${JUSO}?${params}`, { signal: AbortSignal.timeout(6000) });
        if (!res.ok) return null;
        const json = (await res.json()) as { results?: { juso?: Record<string, string>[] | null } };
        const j = json.results?.juso?.[0];
        if (!j?.admCd || j.admCd.length < 10) return null;
        return {
          roadAddr: j.roadAddr ?? '',
          sigunguCd: j.admCd.slice(0, 5),
          bjdongCd: j.admCd.slice(5, 10),
          bun: String(j.lnbrMnnm ?? ''),
          ji: String(j.lnbrSlno ?? ''),
          platGbCd: j.mtYn === '1' ? '1' : '0',
        };
      } catch (e) {
        this.log.warn(`도로명주소 오류: ${(e as Error).message}`);
        return null;
      }
    }
    return this.vworldResolve(q);
  }

  private async vworld<T>(path: 'address' | 'search', params: Record<string, string>): Promise<T | null> {
    const key = this.config.get('VWORLD_API_KEY', { infer: true });
    if (!key) return null;
    const domain = this.config.get('VWORLD_DOMAIN', { infer: true });
    const q = new URLSearchParams({ ...params, key, ...(domain ? { domain } : {}) });
    const res = await fetch(`https://api.vworld.kr/req/${path}?${q}`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const json = (await res.json()) as T & { response?: { status?: string; error?: { text?: string } } };
    if (json.response?.status === 'ERROR') {
      this.log.warn(`브이월드 오류: ${json.response.error?.text ?? ''}`);
      return null;
    }
    return json;
  }

  /** 브이월드: 주소 검색 → 지번 주소 → getcoord(refine) 로 법정동코드 · 번지 */
  private async vworldResolve(q: string): Promise<Resolved | null> {
    try {
      let road = '';
      let parcel = '';
      for (const category of ['road', 'parcel']) {
        const r = await this.vworld<{
          response?: { result?: { items?: { address?: { road?: string; parcel?: string } }[] } };
        }>('search', {
          service: 'search',
          request: 'search',
          version: '2.0',
          crs: 'EPSG:4326',
          type: 'address',
          category,
          query: q,
          size: '1',
          page: '1',
          format: 'json',
        });
        const a = r?.response?.result?.items?.[0]?.address;
        if (a?.parcel) {
          road = a.road ?? '';
          parcel = a.parcel;
          break;
        }
      }
      if (!parcel) return null;
      const c = await this.vworld<{ response?: { refined?: { structure?: { level4LC?: string; level5?: string } } } }>(
        'address',
        {
          service: 'address',
          request: 'getcoord',
          version: '2.0',
          crs: 'epsg:4326',
          type: 'parcel',
          address: parcel,
          refine: 'true',
          simple: 'false',
          format: 'json',
        },
      );
      const code = c?.response?.refined?.structure?.level4LC ?? '';
      const lot = (c?.response?.refined?.structure?.level5 ?? '').trim();
      if (code.length < 10) return { roadAddr: road, sigunguCd: '', bjdongCd: '', bun: '', ji: '', platGbCd: '0' };
      const [bun = '', ji = ''] = lot.replace(/^산\s*/, '').split('-');
      return {
        roadAddr: road,
        sigunguCd: code.slice(0, 5),
        bjdongCd: code.slice(5, 10),
        bun,
        ji,
        platGbCd: lot.startsWith('산') ? '1' : '0',
      };
    } catch (e) {
      this.log.warn(`브이월드 주소 오류: ${(e as Error).message}`);
      return null;
    }
  }
}
