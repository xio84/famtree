import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "@/app/generated/prisma/client"

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient }

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  })

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma

// Tree helpers (family reads and edits go through lib/family/service.ts)
export function getUserTrees(userId: string) {
  return prisma.tree.findMany({
    where: { ownerId: userId },
    orderBy: { updatedAt: "desc" },
  })
}

export function createTree(name: string, userId: string) {
  return prisma.tree.create({ data: { name, ownerId: userId } })
}

export function deleteTree(treeId: string, userId: string) {
  return prisma.tree.delete({ where: { id: treeId, ownerId: userId } })
}

export function getMember(id: string, userId: string) {
  return prisma.member.findFirst({
    where: { id, archived: false, tree: { ownerId: userId } },
  })
}

// Allowlist helpers
export function listAllowedEmails() {
  return prisma.allowedEmail.findMany({ orderBy: { addedAt: "asc" } })
}

export function addAllowedEmail(email: string) {
  return prisma.allowedEmail.create({ data: { email: email.toLowerCase() } })
}

export function removeAllowedEmail(id: string) {
  return prisma.allowedEmail.delete({ where: { id } })
}

export async function isEmailAllowed(email: string) {
  const found = await prisma.allowedEmail.findUnique({ where: { email: email.toLowerCase() } })
  return !!found
}
