import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const hasHostConfig = Boolean(process.env.SQL_HOST || process.env.PGHOST);

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: hasHostConfig
    ? {
        host: process.env.SQL_HOST || process.env.PGHOST || 'localhost',
        port: Number(process.env.PGPORT || 5432),
        user: process.env.SQL_ADMIN_USER || process.env.SQL_USER || process.env.PGUSER || 'postgres',
        password: process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD || process.env.PGPASSWORD || '',
        database: process.env.SQL_DB_NAME || process.env.PGDATABASE || 'teapcare',
        ssl: false
      }
    : {
        url: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/teapcare'
      },
  verbose: true
});
