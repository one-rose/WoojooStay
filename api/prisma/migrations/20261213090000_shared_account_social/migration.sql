-- 공통 계정 (우주스테이 · 우주밸리): 소셜 로그인을 휴대폰 번호 계정에 붙인다. 소셜로만 가입한 계정은 비밀번호가 없다.

-- CreateEnum
CREATE TYPE "wj_social_provider" AS ENUM ('KAKAO', 'NAVER', 'GOOGLE', 'APPLE');

-- AlterEnum
ALTER TYPE "wj_verification_purpose" ADD VALUE 'SOCIAL_LINK';

-- AlterTable
ALTER TABLE "wj_user" ALTER COLUMN "password_hash" DROP NOT NULL;

-- CreateTable
CREATE TABLE "wj_user_social" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "social_provider" "wj_social_provider" NOT NULL,
    "provider_user_id" TEXT NOT NULL,
    "email" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wj_user_social_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "wj_user_social_user_id_idx" ON "wj_user_social"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "wj_user_social_social_provider_provider_user_id_key" ON "wj_user_social"("social_provider", "provider_user_id");

-- AddForeignKey
ALTER TABLE "wj_user_social" ADD CONSTRAINT "wj_user_social_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "wj_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

