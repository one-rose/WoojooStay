-- 관리자 화면 개편: 운영팀 공지, 운영자 활동 기록, 알림 종류 NOTICE
-- AlterEnum
ALTER TYPE "wj_notice_type" ADD VALUE 'NOTICE';

-- CreateTable
CREATE TABLE "wj_announcement" (
    "id" UUID NOT NULL,
    "admin_id" UUID,
    "notice_text" TEXT NOT NULL,
    "link_url" TEXT,
    "target_type" TEXT NOT NULL,
    "property_ids" UUID[],
    "property_count" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wj_announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wj_admin_audit_log" (
    "id" UUID NOT NULL,
    "admin_id" UUID,
    "action_code" TEXT NOT NULL,
    "summary_text" TEXT NOT NULL,
    "target_type" TEXT,
    "target_id" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wj_admin_audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "wj_announcement_created_at_idx" ON "wj_announcement"("created_at");

-- CreateIndex
CREATE INDEX "wj_admin_audit_log_created_at_idx" ON "wj_admin_audit_log"("created_at");

-- CreateIndex
CREATE INDEX "wj_admin_audit_log_admin_id_created_at_idx" ON "wj_admin_audit_log"("admin_id", "created_at");

-- AddForeignKey
ALTER TABLE "wj_announcement" ADD CONSTRAINT "wj_announcement_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "wj_admin_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wj_admin_audit_log" ADD CONSTRAINT "wj_admin_audit_log_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "wj_admin_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

