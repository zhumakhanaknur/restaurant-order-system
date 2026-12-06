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
    try {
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
          user_id INTEGER NOT NULL,
          total_price REAL NOT NULL,
          status TEXT DEFAULT 'Pending'
        )
      `);

      console.log('PostgreSQL деректер қорына сәтті қосылды және кестелер дайындалды.');
    } catch (err) {
      console.error('PostgreSQL кестелерін баптау қатесі:', err.message);
    }
  }

  initPostgresSchema();

  return {
    driver: 'postgres',
    all(sql, params = [], callback) {
      const pgSql = convertPlaceholders(sql);
      pool.query(pgSql, params)
        .then((res) => callback && callback(null, res.rows))
        .catch((err) => callback && callback(err, []));
    },
    get(sql, params = [], callback) {
      const pgSql = convertPlaceholders(sql);
      pool.query(pgSql, params)
        .then((res) => callback && callback(null, res.rows[0] || null))
        .catch((err) => callback && callback(err, null));
    },
    run(sql, params = [], callback) {
      let pgSql = convertPlaceholders(sql);
      const isInsertIntoDishes = /^\s*INSERT\s+INTO\s+dishes\b/i.test(pgSql);
      const isInsertIntoOrders = /^\s*INSERT\s+INTO\s+orders\b/i.test(pgSql);

      if ((isInsertIntoDishes || isInsertIntoOrders) && !/\bRETURNING\b/i.test(pgSql)) {
        pgSql = `${pgSql} RETURNING id`;
      }

      pool.query(pgSql, params)
        .then((res) => {
          const context = {
            lastID: res.rows && res.rows[0] ? res.rows[0].id : undefined,
            changes: res.rowCount || 0
          };
          if (callback) callback.call(context, null);
        })
        .catch((err) => {
          if (callback) callback.call({ lastID: undefined, changes: 0 }, err);
        });
    }
  };
}

const db = DATABASE_URL ? createPostgresAdapter(DATABASE_URL) : createSqliteAdapter();

module.exports = db;
