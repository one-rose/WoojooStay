-- 거래처 · 거래명세서(매입) · 지급 · 고정비 (지출관리 확장)

-- CreateEnum
CREATE TYPE "wj_vendor_terms" AS ENUM ('PER_ORDER', 'MONTH_END', 'MONTHLY', 'CARD');

-- CreateEnum
CREATE TYPE "wj_pay_method" AS ENUM ('TRANSFER', 'CARD', 'CASH');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "wj_expense_source" ADD VALUE 'VENDOR';
ALTER TYPE "wj_expense_source" ADD VALUE 'FIXED';

-- AlterTable
ALTER TABLE "wj_purchase_order" ADD COLUMN     "received_amount" INTEGER,
ADD COLUMN     "received_qty" INTEGER,
ADD COLUMN     "vendor_id" UUID;

-- CreateTable
CREATE TABLE "wj_vendor" (
    "id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "vendor_name" TEXT NOT NULL,
    "expense_category" "wj_expense_category" NOT NULL DEFAULT 'ETC',
    "contact_name" TEXT,
    "phone_no" TEXT,
    "bank_name" TEXT,
    "account_no_enc" TEXT,
    "account_holder" TEXT,
    "vendor_terms" "wj_vendor_terms" NOT NULL DEFAULT 'MONTH_END',
    "pay_day" INTEGER,
    "memo" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "wj_vendor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wj_vendor_invoice" (
    "id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "invoice_date" DATE NOT NULL,
    "invoice_amount" INTEGER NOT NULL,
    "memo" TEXT,
    "is_checked" BOOLEAN NOT NULL DEFAULT true,
    "order_id" UUID,
    "expense_id" UUID,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wj_vendor_invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wj_vendor_payment" (
    "id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "paid_date" DATE NOT NULL,
    "paid_amount" INTEGER NOT NULL,
    "pay_method" "wj_pay_method" NOT NULL DEFAULT 'TRANSFER',
    "memo" TEXT,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wj_vendor_payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wj_fixed_cost" (
    "id" UUID NOT NULL,
    "property_id" UUID NOT NULL,
    "cost_name" TEXT NOT NULL,
    "expense_category" "wj_expense_category" NOT NULL DEFAULT 'ETC',
    "cost_amount" INTEGER NOT NULL,
    "pay_day" INTEGER NOT NULL,
    "pay_method" "wj_pay_method" NOT NULL DEFAULT 'TRANSFER',
    "vendor_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_posted_month" DATE,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "wj_fixed_cost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "wj_vendor_property_id_vendor_name_key" ON "wj_vendor"("property_id", "vendor_name");

-- CreateIndex
CREATE UNIQUE INDEX "wj_vendor_invoice_order_id_key" ON "wj_vendor_invoice"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "wj_vendor_invoice_expense_id_key" ON "wj_vendor_invoice"("expense_id");

-- CreateIndex
CREATE INDEX "wj_vendor_invoice_property_id_invoice_date_idx" ON "wj_vendor_invoice"("property_id", "invoice_date");

-- CreateIndex
CREATE INDEX "wj_vendor_invoice_vendor_id_invoice_date_idx" ON "wj_vendor_invoice"("vendor_id", "invoice_date");

-- CreateIndex
CREATE INDEX "wj_vendor_payment_property_id_paid_date_idx" ON "wj_vendor_payment"("property_id", "paid_date");

-- CreateIndex
CREATE INDEX "wj_vendor_payment_vendor_id_paid_date_idx" ON "wj_vendor_payment"("vendor_id", "paid_date");

-- CreateIndex
CREATE INDEX "wj_fixed_cost_property_id_idx" ON "wj_fixed_cost"("property_id");

-- AddForeignKey
ALTER TABLE "wj_purchase_order" ADD CONSTRAINT "wj_purchase_order_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "wj_vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wj_vendor" ADD CONSTRAINT "wj_vendor_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "wj_property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wj_vendor_invoice" ADD CONSTRAINT "wj_vendor_invoice_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "wj_vendor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wj_vendor_payment" ADD CONSTRAINT "wj_vendor_payment_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "wj_vendor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wj_fixed_cost" ADD CONSTRAINT "wj_fixed_cost_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "wj_property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wj_fixed_cost" ADD CONSTRAINT "wj_fixed_cost_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "wj_vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

