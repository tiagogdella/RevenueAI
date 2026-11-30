-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "questions" TEXT[] DEFAULT ARRAY[]::TEXT[];
