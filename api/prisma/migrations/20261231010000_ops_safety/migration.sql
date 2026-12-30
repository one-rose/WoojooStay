-- 운영 안전장치: 로그인 잠금, 운영자 2단계 인증, 문자 발송 기록, 서버 오류 기록
ALTER TABLE "wj_user" ADD COLUMN "failed_logins" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "locked_until" TIMESTAMPTZ;

ALTER TABLE "wj_admin_user" ADD COLUMN "failed_logins" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "locked_until" TIMESTAMPTZ,
ADD COLUMN "otp_secret" TEXT,
ADD COLUMN "otp_enabled_at" TIMESTAMPTZ;

CREATE TABLE "wj_sms_message" (
    "id" UUID NOT NULL,
    "sms_kind" TEXT NOT NULL,
    "send_channel" TEXT NOT NULL,
    "phone_tail" TEXT NOT NULL,
    "send_status" TEXT NOT NULL,
    "error_text" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "wj_sms_message_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "wj_sms_message_created_at_idx" ON "wj_sms_message"("created_at");

CREATE TABLE "wj_error_issue" (
    "id" UUID NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "route_path" TEXT NOT NULL,
    "error_name" TEXT NOT NULL,
    "error_message" TEXT NOT NULL,
    "stack_text" TEXT,
    "hit_count" INTEGER NOT NULL DEFAULT 1,
    "first_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ,
    CONSTRAINT "wj_error_issue_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "wj_error_issue_fingerprint_key" ON "wj_error_issue"("fingerprint");
CREATE INDEX "wj_error_issue_resolved_at_last_at_idx" ON "wj_error_issue"("resolved_at", "last_at");
