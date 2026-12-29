-- 근무표 개편: 업장마다 근무 종류(24시간·주간·교육 …), 칸 메모, 달마다 특이사항
-- CreateEnum
CREATE TYPE "wj_shift_category" AS ENUM ('WORK', 'TRAINING', 'OFF');

-- AlterTable
ALTER TABLE "wj_work_shift" ADD COLUMN     "shift_kind_id" UUID,
ADD COLUMN     "shift_note" TEXT;

-- CreateTable
CREATE TABLE "wj_shift_kind" (
    "id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "kind_name" TEXT NOT NULL,
    "short_label" TEXT NOT NULL,
    "color_key" TEXT NOT NULL,
    "shift_category" "wj_shift_category" NOT NULL,
    "start_time" TEXT,
    "end_time" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "archived_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wj_shift_kind_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wj_schedule_memo" (
    "property_id" UUID NOT NULL,
    "memo_month" DATE NOT NULL,
    "memo_body" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "wj_schedule_memo_pkey" PRIMARY KEY ("property_id","memo_month")
);

-- CreateIndex
CREATE INDEX "wj_shift_kind_property_id_idx" ON "wj_shift_kind"("property_id");

-- CreateIndex
CREATE INDEX "wj_work_shift_shift_kind_id_idx" ON "wj_work_shift"("shift_kind_id");

-- AddForeignKey
ALTER TABLE "wj_work_shift" ADD CONSTRAINT "wj_work_shift_shift_kind_id_fkey" FOREIGN KEY ("shift_kind_id") REFERENCES "wj_shift_kind"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wj_shift_kind" ADD CONSTRAINT "wj_shift_kind_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "wj_property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wj_schedule_memo" ADD CONSTRAINT "wj_schedule_memo_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "wj_property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

