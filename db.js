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
            user_id INTEGER,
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

  async function safeQuery(sql) {
    try {
      await pool.query(sql);
    } catch (err) {
      // Игнорируем некритичные ошибки миграции
    }
  }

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
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    for (const colSql of [
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'client'`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active INTEGER DEFAULT 1`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`
    ]) {
      await safeQuery(colSql);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS tables (
        id SERIAL PRIMARY KEY,
        table_number TEXT,
        name TEXT,
        qr_code TEXT,
        qr_token TEXT,
        zone TEXT DEFAULT 'main',
        seats INTEGER DEFAULT 4,
        status TEXT DEFAULT 'available',
        reserved_by TEXT,
        reserved_phone TEXT,
        reserved_time TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    for (const colSql of [
      `ALTER TABLE tables ADD COLUMN IF NOT EXISTS table_number TEXT`,
      `ALTER TABLE tables ADD COLUMN IF NOT EXISTS name TEXT`,
      `ALTER TABLE tables ADD COLUMN IF NOT EXISTS qr_code TEXT`,
      `ALTER TABLE tables ADD COLUMN IF NOT EXISTS qr_token TEXT`,
      `ALTER TABLE tables ADD COLUMN IF NOT EXISTS zone TEXT DEFAULT 'main'`,
      `ALTER TABLE tables ADD COLUMN IF NOT EXISTS seats INTEGER DEFAULT 4`,
      `ALTER TABLE tables ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'available'`,
      `ALTER TABLE tables ADD COLUMN IF NOT EXISTS reserved_by TEXT`,
      `ALTER TABLE tables ADD COLUMN IF NOT EXISTS reserved_phone TEXT`,
      `ALTER TABLE tables ADD COLUMN IF NOT EXISTS reserved_time TEXT`,
      `ALTER TABLE tables ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`
    ]) {
      await safeQuery(colSql);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS menu_items (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        price REAL NOT NULL DEFAULT 0,
        cost REAL DEFAULT 0,
        category TEXT,
        prep_time INTEGER DEFAULT 15,
        prep_time_hint TEXT,
        available INTEGER DEFAULT 1,
        is_available INTEGER DEFAULT 1,
        image_url TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    for (const colSql of [
      `ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS description TEXT`,
      `ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS price REAL DEFAULT 0`,
      `ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS cost REAL DEFAULT 0`,
      `ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS category TEXT`,
      `ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS prep_time INTEGER DEFAULT 15`,
      `ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS prep_time_hint TEXT`,
      `ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS available INTEGER DEFAULT 1`,
      `ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS is_available INTEGER DEFAULT 1`,
      `ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS image_url TEXT`,
      `ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`
    ]) {
      await safeQuery(colSql);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS dishes (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        price REAL NOT NULL,
        category TEXT,
        image_url TEXT
      )
    `);
    await safeQuery(`ALTER TABLE dishes ADD COLUMN IF NOT EXISTS image_url TEXT`);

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
        table_number TEXT,
        waiter_id INTEGER,
        chef_id INTEGER,
        delivered_by TEXT,
        customer_name TEXT,
        customer_phone TEXT,
        phone TEXT,
        items_json TEXT,
        notes TEXT,
        comment TEXT,
        total_price REAL DEFAULT 0,
        total_amount REAL DEFAULT 0,
        prep_time INTEGER DEFAULT 15,
        prep_minutes INTEGER DEFAULT 15,
        status TEXT DEFAULT 'Pending',
        payment_status TEXT DEFAULT 'unpaid',
        payment_method TEXT,
        ready_notified INTEGER DEFAULT 0,
        accepted_at TIMESTAMP,
        preparing_at TIMESTAMP,
        ready_at TIMESTAMP,
        delivered_at TIMESTAMP,
        completed_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    for (const colSql of [
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_id INTEGER`,
      `ALTER TABLE orders ALTER COLUMN user_id DROP NOT NULL`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS table_id INTEGER`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS table_number TEXT`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS waiter_id INTEGER`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS chef_id INTEGER`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivered_by TEXT`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_name TEXT`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_phone TEXT`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS phone TEXT`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS items_json TEXT`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS notes TEXT`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS comment TEXT`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS total_price REAL DEFAULT 0`,
      `ALTER TABLE orders ALTER COLUMN total_price DROP NOT NULL`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS total_amount REAL DEFAULT 0`,
      `ALTER TABLE orders ALTER COLUMN total_amount DROP NOT NULL`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS prep_time INTEGER DEFAULT 15`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS prep_minutes INTEGER DEFAULT 15`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Pending'`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'unpaid'`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method TEXT`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS ready_notified INTEGER DEFAULT 0`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMP`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS preparing_at TIMESTAMP`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS ready_at TIMESTAMP`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMP`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`,
      `ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`
    ]) {
      await safeQuery(colSql);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS reservations (
        id SERIAL PRIMARY KEY,
        table_id INTEGER,
        customer_name TEXT,
        customer_phone TEXT,
        phone TEXT,
        guests INTEGER DEFAULT 2,
        reserved_time TEXT,
        status TEXT DEFAULT 'confirmed',
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    for (const colSql of [
      `ALTER TABLE reservations ADD COLUMN IF NOT EXISTS table_id INTEGER`,
      `ALTER TABLE reservations ADD COLUMN IF NOT EXISTS customer_name TEXT`,
      `ALTER TABLE reservations ADD COLUMN IF NOT EXISTS customer_phone TEXT`,
      `ALTER TABLE reservations ADD COLUMN IF NOT EXISTS phone TEXT`,
      `ALTER TABLE reservations ADD COLUMN IF NOT EXISTS guests INTEGER DEFAULT 2`,
      `ALTER TABLE reservations ADD COLUMN IF NOT EXISTS reserved_time TEXT`,
      `ALTER TABLE reservations ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'confirmed'`,
      `ALTER TABLE reservations ADD COLUMN IF NOT EXISTS notes TEXT`,
      `ALTER TABLE reservations ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`
    ]) {
      await safeQuery(colSql);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS order_items (
        id SERIAL PRIMARY KEY,
        order_id INTEGER,
        menu_item_id INTEGER,
        dish_id INTEGER,
        name TEXT,
        price REAL DEFAULT 0,
        unit_price REAL DEFAULT 0,
        quantity INTEGER DEFAULT 1,
        subtotal REAL DEFAULT 0,
        total_price REAL DEFAULT 0,
        status TEXT DEFAULT 'Pending',
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    for (const colSql of [
      `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS order_id INTEGER`,
      `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS menu_item_id INTEGER`,
      `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS dish_id INTEGER`,
      `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS name TEXT`,
      `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS price REAL DEFAULT 0`,
      `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS unit_price REAL DEFAULT 0`,
      `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS quantity INTEGER DEFAULT 1`,
      `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS subtotal REAL DEFAULT 0`,
      `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS total_price REAL DEFAULT 0`,
      `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Pending'`,
      `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS notes TEXT`,
      `ALTER TABLE order_items ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`
    ]) {
      await safeQuery(colSql);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS payments (
        id SERIAL PRIMARY KEY,
        order_id INTEGER,
        amount REAL DEFAULT 0,
        total_price REAL DEFAULT 0,
        method TEXT DEFAULT 'kaspi',
        payment_method TEXT DEFAULT 'kaspi',
        status TEXT DEFAULT 'pending',
        reference TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    for (const colSql of [
      `ALTER TABLE payments ADD COLUMN IF NOT EXISTS order_id INTEGER`,
      `ALTER TABLE payments ADD COLUMN IF NOT EXISTS amount REAL DEFAULT 0`,
      `ALTER TABLE payments ADD COLUMN IF NOT EXISTS total_price REAL DEFAULT 0`,
      `ALTER TABLE payments ADD COLUMN IF NOT EXISTS method TEXT DEFAULT 'kaspi'`,
      `ALTER TABLE payments ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'kaspi'`,
      `ALTER TABLE payments ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending'`,
      `ALTER TABLE payments ADD COLUMN IF NOT EXISTS reference TEXT`,
      `ALTER TABLE payments ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`,
      `ALTER TABLE payments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`
    ]) {
      await safeQuery(colSql);
    }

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
        const isInsertIntoReservations = /^\s*INSERT\s+INTO\s+reservations\b/i.test(pgSql);
        const isInsertIntoOrderItems = /^\s*INSERT\s+INTO\s+order_items\b/i.test(pgSql);
        const isInsertIntoPayments = /^\s*INSERT\s+INTO\s+payments\b/i.test(pgSql);

        if (
          (isInsertIntoDishes ||
            isInsertIntoOrders ||
            isInsertIntoUsers ||
            isInsertIntoTables ||
            isInsertIntoMenuItems ||
            isInsertIntoReservations ||
            isInsertIntoOrderItems ||
            isInsertIntoPayments) &&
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
