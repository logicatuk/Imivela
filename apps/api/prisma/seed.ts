// Prisma seed entry (prisma.config.ts): seeds demo profiles + admin via the domain store
// (Postgres when DATABASE_URL set, JSON otherwise). Demo = labelled, never real users.
import { Imivela } from '../src/core.ts';
import { openStore } from '../src/postgres.ts';
const { store, kind } = await openStore();
const app = new Imivela(store);
console.log(kind, 'demo:', app.seedDemo());
if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) console.log('admin:', app.seedAdmin(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD));
if ('flush' in store) await (store as any).flush();
