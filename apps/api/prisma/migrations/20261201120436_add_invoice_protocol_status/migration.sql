/*
  Warnings:

  - Added the required column `protocol` to the `Invoice` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('SIMULATED_AUTHORIZED');

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "protocol" TEXT NOT NULL,
ADD COLUMN     "status" "InvoiceStatus" NOT NULL DEFAULT 'SIMULATED_AUTHORIZED';
