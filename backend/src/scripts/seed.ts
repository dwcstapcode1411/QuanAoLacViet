import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { dbConfig } from '../config/db';
import { env } from '../config/env';

function findDatabaseDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../../database'),
    path.resolve(process.cwd(), '../database'),
    path.resolve(process.cwd(), 'database'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'schema.sql'))) {
      return dir;
    }
  }
  throw new Error('Không tìm thấy thư mục database/schema.sql.');
}

function adaptSqlForTargetDb(sql: string, targetDb: string, isCloudUrl: boolean): string {
  if (!isCloudUrl && targetDb === 'lac_viet_smart_retail') {
    return sql;
  }
  // On Aiven/Railway Cloud MySQL, managed DB name (e.g. defaultdb / railway) already exists
  return sql
    .replace(/CREATE DATABASE IF NOT EXISTS\s+`?lac_viet_smart_retail`?[^;]*;/gi, '')
    .replace(/USE\s+`?lac_viet_smart_retail`?\s*;/gi, `USE \`${targetDb}\`;`);
}

async function main() {
  const dbDir = findDatabaseDir();
  const rawSchema = fs.readFileSync(path.join(dbDir, 'schema.sql'), 'utf8');
  const rawSeed = fs.readFileSync(path.join(dbDir, 'seed_data.sql'), 'utf8');

  const isCloudUrl = Boolean(env.databaseUrl.trim());
  const schemaSql = adaptSqlForTargetDb(rawSchema, dbConfig.database, isCloudUrl);
  const seedSql = adaptSqlForTargetDb(rawSeed, dbConfig.database, isCloudUrl);

  console.log(
    `[DB:SEED] Connecting to ${dbConfig.host}:${dbConfig.port} (target DB: ${dbConfig.database}, SSL=${dbConfig.useSsl})...`
  );

  const conn = await mysql.createConnection({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    ...(isCloudUrl ? { database: dbConfig.database } : {}),
    multipleStatements: true,
    charset: 'utf8mb4',
    allowPublicKeyRetrieval: true,
    ...(dbConfig.useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });

  try {
    console.log('[DB:SEED] Applying database/schema.sql (22 tables)...');
    await conn.query(schemaSql);

    console.log('[DB:SEED] Importing database/seed_data.sql...');
    await conn.query(seedSql);

    const [[counts]] = await conn.query<mysql.RowDataPacket[]>(
      `SELECT
        (SELECT COUNT(*) FROM roles) AS roles_count,
        (SELECT COUNT(*) FROM users) AS users_count,
        (SELECT COUNT(*) FROM products) AS products_count,
        (SELECT COUNT(*) FROM product_variants) AS variants_count,
        (SELECT COUNT(*) FROM promotions) AS promos_count`
    );
    console.log('[DB:SEED] Completed successfully:', counts);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('[DB:SEED] Failed:', err);
  process.exit(1);
});
