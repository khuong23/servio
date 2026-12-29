import { config as loadEnv } from 'dotenv';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { createPrismaAdapter } from '@pbl6/service-kit/prisma';
import { CATALOG_STATUS } from '@pbl6/auth';
import { seedPermissions } from './seed/seed-permissions';

loadEnv({ path: '.env', quiet: true });
loadEnv({ path: '../../.env', quiet: true });

async function main(): Promise<void> {
  const url = process.env.IDENTITY_DATABASE_URL;
  if (!url) {
    throw new Error('IDENTITY_DATABASE_URL is not set');
  }
  const prisma = new PrismaClient({ adapter: createPrismaAdapter(url) });
  try {
    await seedPermissions(prisma);
    console.log(
      `Seeded permission catalog (${CATALOG_STATUS}).`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
