import { Imivela } from './core.ts';
import { openStore } from './postgres.ts';
const { store, kind, note } = await openStore();
console.log(`[store] ${kind}: ${note}`);
const app = new Imivela(store);
console.log('demo:', app.seedDemo());
if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) console.log('admin:', app.seedAdmin(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD));
else console.log('Set ADMIN_EMAIL + ADMIN_PASSWORD to create the super-admin.');
if ('flush' in store) await (store as any).flush();
