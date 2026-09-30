import bcrypt from 'bcryptjs';
import prisma from '../src/utils/prisma';
async function main() {
  const email = 'phase7.verify.admin@example.com';
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) { console.log('exists', existing.id); return; }
  const hash = await bcrypt.hash('VerifyAdmin123!', 12);
  const user = await prisma.user.create({
    data: { name: 'Phase7 Verify Admin', email, password: hash, role: 'ADMIN', status: 'ACTIVE', authProvider: 'LOCAL' },
  });
  console.log('created', user.id);
}
main().finally(() => prisma.$disconnect());
