-- 업장 건물 현황 — 건축물대장 요약을 업장에 받아 둔다
-- AlterTable
ALTER TABLE "wj_property" ADD COLUMN     "building_fetched_at" TIMESTAMPTZ,
ADD COLUMN     "building_info" JSONB;
