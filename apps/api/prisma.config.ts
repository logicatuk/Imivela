// Prisma 7 config: connection URL lives here (not in schema).
export default {
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'node prisma/seed.ts' },
  datasource: { url: process.env.DATABASE_URL ?? 'postgresql://imivela:imivela@localhost:5432/imivela' },
};
