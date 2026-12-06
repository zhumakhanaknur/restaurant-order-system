const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const { Pool } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL;

const SEED_DISHES = [
  { id: 1, name: 'Пицца Маргерита', price: 2500, category: 'Ыстық тағам', image_url: '' },
  { id: 2, name: 'Бургер', price: 2200, category: 'Ыстық тағам', image_url: '' },
  { id: 3, name: 'Стейк', price: 4500, category: 'Ыстық тағам', image_url: '' }
];

function convertPlaceholders(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function createSqliteAdapter() {
  const dbPath = path.resolve(__dirname, 'restaurant.db');
  const sqliteDb = new sqlite3.Database(dbPath, (err) => {
    if (err) {
      console.error('SQLite деректер қорына қосылу қатесі:', err.message);
    } else {
      console.log('SQLite деректер қорына сәтті қосылды.');
      initSqliteSchema(sqliteDb);
    }
  });

  function ensureDishesTable(instance, done) {
    instance.all(`PRAGMA table_info(dishes)`, [], (err, columns) => {
      if (err || !Array.isArray(columns) || columns.length === 0) {
        instance.run(
          `CREATE TABLE IF NOT EXISTS dishes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            price REAL NOT NULL,
            category TEXT,
            image_url TEXT
          )`,
          done
        );
        return;
      }

      const hasId = columns.some((c) => c.name === 'id');
      const hasImageUrl = columns.some((c) => c.name === 'image_url');

      if (!hasId) {
        instance.serialize(() => {
          instance.run(`ALTER TABLE dishes RENAME TO dishes_legacy_${Date.now()}`);
          instance.run(
            `CREATE TABLE dishes (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              name TEXT NOT NULL,
              price REAL NOT NULL,
              category TEXT,
              image_url TEXT
            )`,
            done
          );
        });
        return;
      }

      if (!hasImageUrl) {
        instance.run(`ALTER TABLE dishes ADD COLUMN image_url TEXT`, () => done && done());
      } else if (done) {
        done();
      }
    });
  }

  function initSqliteSchema(instance) {
    ensureDishesTable(instance, () => {
      instance.serialize(() => {
        const stmt = instance.prepare(
          `INSERT OR IGNORE INTO dishes (id, name, price, category, image_url) VALUES (?, ?, ?, ?, ?)`
        );
        for (const dish of SEED_DISHES) {
          stmt.run([dish.id, dish.name, dish.price, dish.category, dish.image_url]);
        }
        stmt.finalize();

        instance.run(`
          CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            total_price REAL NOT NULL,
            status TEXT DEFAULT 'Pending'
          )
        `);
      });
    });
  }

  return {
    driver: 'sqlite',
    all(sql, params = [], callback) {
      sqliteDb.all(sql, params, callback);
    },
    get(sql, params = [], callback) {
      sqliteDb.get(sql, params, callback);
    },
    run(sql, params = [], callback) {
      sqliteDb.run(sql, params, function (err) {
        if (callback) {
          callback.call(
            { lastID: this ? this.lastID : undefined, changes: this ? this.changes : 0 },
            err
          );
        }
      });
    }
  };
}

function createPostgresAdapter(connectionString) {
  const isLocal =
    connectionString.includes('localhost') || connectionString.includes('127.0.0.1');

  const pool = new Pool({
    connectionString,
    ssl: isLocal ? false : { rejectUnauthorized: false }
  });

  pool.on('error', (err) => {
    console.error('PostgreSQL pool қатесі:', err.message);
  });

  async function initPostgresSchema() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username TEXT UNIQUE,
        full_name TEXT,
        name TEXT,
        phone TEXT,
        email TEXT,
        password_hash TEXT,
        role TEXT DEFAULT 'client',
        is_active INTEGER DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name TEXT`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'client'`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active INTEGER DEFAULT 1`);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS tables (
        id SERIAL PRIMARY KEY,
        table_number TEXT,
        qr_code TEXT,
        qr_token TEXT,
        zone TEXT DEFAULT 'main',
        seats INTEGER DEFAULT 4,
        status TEXT DEFAULT 'available',
        reserved_by TEXT,
        reserved_phone TEXT,
        reserved_time TEXT
      )
    `);
    await pool.query(`ALTER TABLE tables ADD COLUMN IF NOT EXISTS qr_code TEXT`);
    await pool.query(`ALTER TABLE tables ADD COLUMN IF NOT EXISTS qr_token TEXT`);
    await pool.query(`ALTER TABLE tables ADD COLUMN IF NOT EXISTS zone TEXT DEFAULT 'main'`);
    await pool.query(`ALTER TABLE tables ADD COLUMN IF NOT EXISTS seats INTEGER DEFAULT 4`);
    await pool.query(`ALTER TABLE tables ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'available'`);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS menu_items (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        price REAL NOT NULL,
        cost REAL DEFAULT 0,
        category TEXT,
        prep_time INTEGER DEFAULT 15,
        prep_time_hint TEXT,
        available INTEGER DEFAULT 1,
        is_available INTEGER DEFAULT 1,
        image_url TEXT
      )
    `);
    await pool.query(`ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS cost REAL DEFAULT 0`);
    await pool.query(`ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS prep_time INTEGER DEFAULT 15`);
    await pool.query(`ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS prep_time_hint TEXT`);
    await pool.query(`ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS available INTEGER DEFAULT 1`);
    await pool.query(`ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS is_available INTEGER DEFAULT 1`);
    await pool.query(`ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS image_url TEXT`);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS dishes (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        price REAL NOT NULL,
        category TEXT,
        image_url TEXT
      )
    `);

    await pool.query(`ALTER TABLE dishes ADD COLUMN IF NOT EXISTS image_url TEXT`);

    for (const dish of SEED_DISHES) {
      await pool.query(
        `INSERT INTO dishes (id, name, price, category, image_url)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING`,
        [dish.id, dish.name, dish.price, dish.category, dish.image_url]
      );
    }

    await pool.query(`
      SELECT setval(
        pg_get_serial_sequence('dishes', 'id'),
        COALESCE((SELECT MAX(id) FROM dishes), 1),
        true
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        user_id INTEGER,
        table_id INTEGER,
        customer_name TEXT,
        customer_phone TEXT,
        items_json TEXT,
        total_price REAL NOT NULL,
        total_amount REAL DEFAULT 0,
        status TEXT DEFAULT 'Pending',
        payment_status TEXT DEFAULT 'unpaid',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_id INTEGER`);
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS table_id INTEGER`);
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_name TEXT`);
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_phone TEXT`);
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS items_json TEXT`);
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS total_price REAL DEFAULT 0`);
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS total_amount REAL DEFAULT 0`);
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Pending'`);
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'unpaid'`);
    await pool.query(`ALTER TABLE orders ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`);

    console.log('PostgreSQL деректер қорына сәтті қосылды және кестелер дайындалды.');
  }

  const readyPromise = initPostgresSchema().catch((err) => {
    console.error('PostgreSQL кестелерін баптау қатесі:', err.message);
    throw err;
  });

  return {
    driver: 'postgres',
    async all(sql, params = [], callback) {
      try {
        await readyPromise;
        const pgSql = convertPlaceholders(sql);
        const res = await pool.query(pgSql, params);
        if (callback) callback(null, res.rows);
      } catch (err) {
        if (callback) callback(err, []);
      }
    },
    async get(sql, params = [], callback) {
      try {
        await readyPromise;
        const pgSql = convertPlaceholders(sql);
        const res = await pool.query(pgSql, params);
        if (callback) callback(null, res.rows[0] || null);
      } catch (err) {
        if (callback) callback(err, null);
      }
    },
    async run(sql, params = [], callback) {
      try {
        await readyPromise;
        let pgSql = convertPlaceholders(sql);
        const isInsertIntoDishes = /^\s*INSERT\s+INTO\s+dishes\b/i.test(pgSql);
        const isInsertIntoOrders = /^\s*INSERT\s+INTO\s+orders\b/i.test(pgSql);
        const isInsertIntoUsers = /^\s*INSERT\s+INTO\s+users\b/i.test(pgSql);
        const isInsertIntoTables = /^\s*INSERT\s+INTO\s+tables\b/i.test(pgSql);
        const isInsertIntoMenuItems = /^\s*INSERT\s+INTO\s+menu_items\b/i.test(pgSql);

        if (
          (isInsertIntoDishes ||
            isInsertIntoOrders ||
            isInsertIntoUsers ||
            isInsertIntoTables ||
            isInsertIntoMenuItems) &&
          !/\bRETURNING\b/i.test(pgSql)
        ) {
          pgSql = `${pgSql} RETURNING id`;
        }

        const res = await pool.query(pgSql, params);
        const context = {
          lastID: res.rows && res.rows[0] ? res.rows[0].id : undefined,
          changes: res.rowCount || 0
        };
        if (callback) callback.call(context, null);
      } catch (err) {
        if (callback) callback.call({ lastID: undefined, changes: 0 }, err);
      }
    }
  };
}

const db = DATABASE_URL ? createPostgresAdapter(DATABASE_URL) : createSqliteAdapter();

module.exports = db;
