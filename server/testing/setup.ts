import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import '@/shared/testing/steady-clock';

await applyD1Migrations(env.DB, env.MIGRATIONS);
