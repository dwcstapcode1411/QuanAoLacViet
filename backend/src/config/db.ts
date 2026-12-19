import mysql, { PoolConnection, PoolOptions, RowDataPacket } from 'mysql2/promise';
import { env } from './env';

export interface ResolvedDbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  useSsl: boolean;
}

export function resolveDbConfig(): ResolvedDbConfig {
  if (env.databaseUrl.trim()) {
    const parsed = new URL(env.databaseUrl.trim());
    const sslParam = (
      parsed.searchParams.get('ssl-mode') ||
      parsed.searchParams.get('ssl') ||
      ''
    ).toLowerCase();
    const isLocalHost = ['localhost', '127.0.0.1', 'mysql'].includes(parsed.hostname);
    const useSsl =
      env.dbSsl === 'false'
        ? false
        : env.dbSsl === 'true' ||
          sslParam === 'required' ||
          sslParam === 'true' ||
          !isLocalHost;

    return {
      host: parsed.hostname,
      port: Number(parsed.port || 3306),
      user: decodeURIComponent(parsed.username || 'root'),
      password: decodeURIComponent(parsed.password || ''),
      database: parsed.pathname.replace(/^\//, '') || env.dbName,
      useSsl,
    };
  }

  return {
    host: env.dbHost,
    port: env.dbPort,
    user: env.dbUser,
    password: env.dbPassword,
    database: env.dbName,
    useSsl: env.dbSsl === 'true',
  };
}

export const dbConfig = resolveDbConfig();

const poolOptions: PoolOptions = {
  host: dbConfig.host,
  port: dbConfig.port,
  user: dbConfig.user,
  password: dbConfig.password,
  database: dbConfig.database,
  waitForConnections: true,
  connectionLimit: 15,
  queueLimit: 0,
  charset: 'utf8mb4',
  decimalNumbers: true,
  timezone: '+07:00',
  allowPublicKeyRetrieval: true,
  ...(dbConfig.useSsl
    ? {
        ssl: {
          rejectUnauthorized: false,
        },
      }
    : {}),
};

export const pool = mysql.createPool(poolOptions);

export async function withTransaction<T>(
  callback: (conn: PoolConnection) => Promise<T>
): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await callback(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export async function ensureSchemaUpgrades(): Promise<void> {
  try {
    const [pImg] = await pool.query<RowDataPacket[]>(
      `SHOW COLUMNS FROM products LIKE 'image_url'`
    );
    if (pImg.length > 0 && !String(pImg[0].Type).toLowerCase().includes('mediumtext')) {
      await pool.query(`ALTER TABLE products MODIFY COLUMN image_url MEDIUMTEXT NULL`);
    }

    const [pvImg] = await pool.query<RowDataPacket[]>(
      `SHOW COLUMNS FROM product_variants LIKE 'image_url'`
    );
    if (pvImg.length === 0) {
      await pool.query(
        `ALTER TABLE product_variants ADD COLUMN image_url MEDIUMTEXT NULL AFTER qr_token`
      );
    } else if (!String(pvImg[0].Type).toLowerCase().includes('mediumtext')) {
      await pool.query(`ALTER TABLE product_variants MODIFY COLUMN image_url MEDIUMTEXT NULL`);
    }

    const [pvSize] = await pool.query<RowDataPacket[]>(
      `SHOW COLUMNS FROM product_variants LIKE 'size'`
    );
    if (pvSize.length > 0 && !String(pvSize[0].Type).toLowerCase().includes('freesize')) {
      await pool.query(
        `ALTER TABLE product_variants MODIFY COLUMN size ENUM('S', 'M', 'L', 'XL', 'Freesize') NOT NULL`
      );
    }

    const [cpPhotos] = await pool.query<RowDataPacket[]>(
      `SHOW COLUMNS FROM customer_profiles LIKE 'saved_tryon_photos'`
    );
    if (cpPhotos.length === 0) {
      await pool.query(
        `ALTER TABLE customer_profiles ADD COLUMN saved_tryon_photos MEDIUMTEXT NULL AFTER preferred_size`
      );
    }
  } catch (err) {
    console.warn(
      '[DB] Schema upgrade check skipped/warn:',
      err instanceof Error ? err.message : err
    );
  }
}

export async function waitForDatabase(maxRetries = 15, delayMs = 2000): Promise<void> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const conn = await pool.getConnection();
      await conn.ping();
      conn.release();
      console.log(
        `[DB] Connected to MySQL ${dbConfig.host}:${dbConfig.port}/${dbConfig.database}${
          dbConfig.useSsl ? ' (SSL)' : ''
        }`
      );
      await ensureSchemaUpgrades();
      return;
    } catch (err) {
      console.warn(
        `[DB] Waiting for MySQL (${attempt}/${maxRetries}): ${(err as Error).message}`
      );
      if (attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
