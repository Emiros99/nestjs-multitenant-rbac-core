import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

// bcrypt cost factor. Kept in sync with the AuthService registration flow.
const BCRYPT_ROUNDS = 12;

// Shared password for every seeded account (development convenience only).
const SEED_PASSWORD = 'Password123!';

interface SeedUser {
  email: string;
  role: Role;
}

interface SeedTenant {
  slug: string;
  name: string;
  users: SeedUser[];
}

/**
 * Idempotent database seeder.
 *
 * Every entity is created via `upsert` keyed on its natural unique column
 * (tenant.slug / user.email), so running the seed repeatedly converges to the
 * same state without producing duplicates or failing on unique constraints.
 */
async function main(): Promise<void> {
  const passwordHash = await bcrypt.hash(SEED_PASSWORD, BCRYPT_ROUNDS);

  const tenants: SeedTenant[] = [
    {
      slug: 'platform',
      name: 'Platform',
      users: [{ email: 'superadmin@platform.test', role: Role.SUPERADMIN }],
    },
    {
      slug: 'tenant-a',
      name: 'Tenant A',
      users: [
        { email: 'admin@tenant-a.test', role: Role.TENANT_ADMIN },
        { email: 'user@tenant-a.test', role: Role.USER },
      ],
    },
    {
      slug: 'tenant-b',
      name: 'Tenant B',
      users: [
        { email: 'admin@tenant-b.test', role: Role.TENANT_ADMIN },
        { email: 'user@tenant-b.test', role: Role.USER },
      ],
    },
  ];

  for (const tenantSeed of tenants) {
    const tenant = await prisma.tenant.upsert({
      where: { slug: tenantSeed.slug },
      update: { name: tenantSeed.name },
      create: { slug: tenantSeed.slug, name: tenantSeed.name },
    });

    for (const userSeed of tenantSeed.users) {
      await prisma.user.upsert({
        where: { email: userSeed.email },
        update: {
          role: userSeed.role,
          passwordHash,
          tenantId: tenant.id,
        },
        create: {
          email: userSeed.email,
          passwordHash,
          role: userSeed.role,
          tenantId: tenant.id,
        },
      });
    }

    console.log(`Seeded tenant "${tenant.slug}" with ${tenantSeed.users.length} user(s).`);
  }

  console.log('Seeding complete. Default password for all accounts: %s', SEED_PASSWORD);
}

main()
  .catch((error) => {
    console.error('Seeding failed:', error);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
