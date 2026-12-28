import EmbeddedPostgres from '../backend/node_modules/embedded-postgres/dist/index.js';
import { readFileSync } from 'node:fs';
const config = JSON.parse(readFileSync(new URL('../.local/postgres.json', import.meta.url), 'utf8'));
const databaseDir = new URL('../.local/postgres', import.meta.url);
const { fileURLToPath } = await import('node:url');
const postgres = new EmbeddedPostgres({
  databaseDir: fileURLToPath(databaseDir), user: config.user, password: config.password,
  port: config.port, authMethod: 'scram-sha-256', persistent: true,
  postgresFlags: ['-h', '127.0.0.1'], onLog: () => {},
  onError: () => {},
});
await postgres.start();
console.log('Existing local database started; no seeds or migrations applied.');
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await postgres.stop(); process.exit(0); });
setInterval(() => {}, 60000);
