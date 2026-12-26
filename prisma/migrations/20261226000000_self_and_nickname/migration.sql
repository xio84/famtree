-- AlterTable: who "me" is in each tree (was kept only in the browser).
ALTER TABLE "Tree" ADD COLUMN "selfMemberId" TEXT;

-- AlterTable: optional nickname / name people use (e.g. "Kak Oi").
ALTER TABLE "Member" ADD COLUMN "nickname" TEXT;
