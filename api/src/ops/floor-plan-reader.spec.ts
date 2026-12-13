import { describe, expect, it } from 'vitest';
import { parseFloorPlan } from './floor-plan-reader.js';

describe('parseFloorPlan', () => {
  it('앞뒤 설명이 붙어도 JSON 만 읽고 층·호수 순으로 정렬한다', () => {
    const raw = `찾았어요:\n{"rooms":[{"number":"302","floor":3},{"number":"201","floor":"2","roomType":"디럭스 트윈"}],"skipped":["계단"]}\n끝`;
    const r = parseFloorPlan(raw, 'openai');
    expect(r.rooms.map((x) => x.number)).toEqual(['201', '302']);
    expect(r.rooms[0]).toEqual({ number: '201', floor: 2, roomType: '디럭스 트윈', unsure: null });
    expect(r.skipped).toEqual(['계단']);
  });

  it('같은 호수는 하나만, 빈 호수·이상한 층은 버린다', () => {
    const raw = JSON.stringify({
      rooms: [
        { number: 306, floor: 3, unsure: '글씨가 흐려요' },
        { number: '306', floor: 3 },
        { number: '', floor: 3 },
        { number: '별관-1', floor: 999 },
      ],
    });
    const r = parseFloorPlan(raw, 'anthropic');
    expect(r.rooms).toEqual([
      { number: '306', floor: 3, roomType: null, unsure: '글씨가 흐려요' },
      { number: '별관-1', floor: null, roomType: null, unsure: null },
    ]);
  });

  it('JSON 이 아니면 빈 결과', () => {
    expect(parseFloorPlan('읽을 수 없어요', 'openai')).toEqual({ engine: 'openai', rooms: [], skipped: [] });
    expect(parseFloorPlan('{깨진', 'openai').rooms).toEqual([]);
  });
});
