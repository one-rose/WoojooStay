-- 운영자 로그인: 이메일 → 아이디 (예전 계정은 그 이메일이 그대로 아이디)
ALTER TABLE "wj_admin_user" RENAME COLUMN "email" TO "login_id";
ALTER INDEX "wj_admin_user_email_key" RENAME TO "wj_admin_user_login_id_key";
