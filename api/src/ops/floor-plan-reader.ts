import Anthropic from '@anthropic-ai/sdk';
import { Injectable, Logger } from '@nestjs/common';

/** AI 가 읽은 객실 하나 — 저장 전 사장님이 확인한다 */
export interface FloorPlanRoom {
  number: string;
  floor: number | null;
  roomType: string | null;
  /** 글씨가 흐리거나 짐작한 값이면 이유 — 화면에서 노랗게 보여 "맞나요?" 를 묻는다 */
  unsure: string | null;
}

export interface FloorPlanReading {
  engine: 'openai' | 'anthropic' | 'manual';
  rooms: FloorPlanRoom[];
  /** 객실이 아니라서 뺀 칸 — 예: "5층 계단 옆 창고" */
  skipped: string[];
}

export interface FloorPlanImage {
  buffer: Buffer;
  mimeType: string;
}

/** 평면도 사진 → 층·호수 (Astra 도입 1단계). 사진은 저장하지 않고 읽기만 한다. */
export abstract class FloorPlanReader {
  abstract read(images: FloorPlanImage[]): Promise<FloorPlanReading>;
}

/** 키가 없을 때: 빈 결과 — 화면이 "직접 입력" 으로 안내 */
@Injectable()
export class ManualFloorPlanReader extends FloorPlanReader {
  async read(): Promise<FloorPlanReading> {
    return { engine: 'manual', rooms: [], skipped: [] };
  }
}

export const FLOOR_PLAN_PROMPT = `숙박업소(호텔·모텔·게스트하우스) 층별 평면도 사진입니다. 사진이 여러 장이면 층이 다를 수 있습니다.
손님이 묵는 객실만 찾아 아래 JSON 한 개만 출력하세요. 설명 문장은 쓰지 마세요.
{"rooms":[{"number":"301","floor":3,"roomType":null,"unsure":null}],"skipped":["5층 계단 옆 창고"]}
규칙:
- number: 도면에 적힌 호수 그대로(숫자·하이픈·한글). 적힌 게 없으면 그 방은 넣지 말 것.
- floor: 도면 제목(3F, 3층)이나 호수 앞자리로 정한 층 숫자. 모르면 null.
- roomType: 도면에 객실 타입(예: 디럭스 트윈)이 적혀 있을 때만. 아니면 null.
- unsure: 글씨가 흐리거나, 가려졌거나, 짐작한 값이면 짧은 이유(예: "글씨가 흐려요"). 확실하면 null.
- 복도·계단·엘리베이터·창고·린넨실·프런트·화장실(공용)·사무실은 rooms 에 넣지 말고 skipped 에 짧게.
- 같은 호수를 두 번 넣지 말 것.`;

const MAX_ROOMS = 300;

/** 모델이 낸 글을 객실 목록으로 — 이상한 값은 버리고, 같은 호수는 하나만 */
export function parseFloorPlan(raw: string, engine: FloorPlanReading['engine']): FloorPlanReading {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return { engine, rooms: [], skipped: [] };
  let j: unknown;
  try {
    j = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return { engine, rooms: [], skipped: [] };
  }
  const obj = (j ?? {}) as { rooms?: unknown; skipped?: unknown };
  const seen = new Set<string>();
  const rooms: FloorPlanRoom[] = [];
  for (const r of Array.isArray(obj.rooms) ? obj.rooms : []) {
    if (!r || typeof r !== 'object') continue;
    const x = r as Record<string, unknown>;
    const number =
      typeof x.number === 'string' ? x.number.trim() : typeof x.number === 'number' ? String(x.number) : '';
    if (!number || number.length > 20 || seen.has(number)) continue;
    seen.add(number);
    const floorRaw = typeof x.floor === 'number' ? x.floor : typeof x.floor === 'string' ? Number(x.floor) : NaN;
    const floor = Number.isInteger(floorRaw) && floorRaw >= -5 && floorRaw <= 200 ? floorRaw : null;
    const roomType = typeof x.roomType === 'string' && x.roomType.trim() ? x.roomType.trim().slice(0, 40) : null;
    const unsure = typeof x.unsure === 'string' && x.unsure.trim() ? x.unsure.trim().slice(0, 60) : null;
    rooms.push({ number, floor, roomType, unsure });
    if (rooms.length >= MAX_ROOMS) break;
  }
  const skipped = (Array.isArray(obj.skipped) ? obj.skipped : [])
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .map((s) => s.trim().slice(0, 60))
    .slice(0, 20);
  rooms.sort(
    (a, b) => (a.floor ?? 999) - (b.floor ?? 999) || a.number.localeCompare(b.number, 'ko', { numeric: true }),
  );
  return { engine, rooms, skipped };
}

/** OpenAI (GPT-6.3 Astra 등) — SDK 없이 Chat Completions 로 사진을 보낸다 */
export class OpenAiFloorPlanReader extends FloorPlanReader {
  private readonly logger = new Logger('FloorPlan');

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly fallback: ManualFloorPlanReader,
  ) {
    super();
  }

  async read(images: FloorPlanImage[]): Promise<FloorPlanReading> {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          model: this.model,
          messages: [
            {
              role: 'user',
              content: [
                ...images.map((i) => ({
                  type: 'image_url',
                  image_url: { url: `data:${i.mimeType};base64,${i.buffer.toString('base64')}` },
                })),
                { type: 'text', text: FLOOR_PLAN_PROMPT },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(90_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
      return parseFloorPlan(data.choices?.[0]?.message?.content ?? '', 'openai');
    } catch (err) {
      this.logger.warn(`평면도 읽기 실패(OpenAI) → 직접 입력: ${(err as Error).message}`);
      return this.fallback.read();
    }
  }
}

/** Claude 로 평면도 읽기 */
export class AnthropicFloorPlanReader extends FloorPlanReader {
  private readonly logger = new Logger('FloorPlan');
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    private readonly model: string,
    private readonly fallback: ManualFloorPlanReader,
  ) {
    super();
    this.client = new Anthropic({ apiKey });
  }

  async read(images: FloorPlanImage[]): Promise<FloorPlanReading> {
    try {
      const res = await this.client.messages.create({
        model: this.model,
        max_tokens: 4000,
        messages: [
          {
            role: 'user',
            content: [
              ...images.map((i) => ({
                type: 'image' as const,
                source: {
                  type: 'base64' as const,
                  media_type: i.mimeType as 'image/jpeg' | 'image/png' | 'image/webp',
                  data: i.buffer.toString('base64'),
                },
              })),
              { type: 'text', text: FLOOR_PLAN_PROMPT },
            ],
          },
        ],
      });
      return parseFloorPlan(res.content.map((b) => (b.type === 'text' ? b.text : '')).join(''), 'anthropic');
    } catch (err) {
      this.logger.warn(`평면도 읽기 실패(Claude) → 직접 입력: ${(err as Error).message}`);
      return this.fallback.read();
    }
  }
}
