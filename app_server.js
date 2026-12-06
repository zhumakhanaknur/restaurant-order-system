const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const db = require('./db');

const PORT = process.env.PORT || 3000;
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');
const JWT_SECRET = process.env.APP_SECRET || 'rms-dev-secret-key-2026';

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function normalizeSql(sql) {
  if (db.driver !== 'postgres') return sql;
  let index = 0;
  let converted = sql.replace(/\?/g, () => `$${++index}`);
  converted = converted.replace(/\bINSERT\s+OR\s+IGNORE\s+INTO\b/gi, 'INSERT INTO');
  if (/\bINSERT\s+INTO\b/i.test(converted) && !/\bON\s+CONFLICT\b/i.test(converted)) {
    converted = `${converted} ON CONFLICT DO NOTHING`;
  }
  return converted;
}

function run(sql, params = []) {
  const query = normalizeSql(sql);
  return new Promise((resolve, reject) => {
    db.run(query, params, function onRun(err) {
      if (err) reject(err);
      else resolve({ lastID: this ? this.lastID : undefined, changes: this ? this.changes : 0 });
    });
  });
}

function get(sql, params = []) {
  const query = normalizeSql(sql);
  return new Promise((resolve, reject) => {
    db.get(query, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function all(sql, params = []) {
  const query = normalizeSql(sql);
  return new Promise((resolve, reject) => {
    db.all(query, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
}

function hashPassword(password) {
  return crypto.createHash('sha256').update(String(password)).digest('hex');
}

function signToken(payload) {
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: Date.now() + 1000 * 60 * 60 * 24 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', JWT_SECRET).update(body).digest('base64url');
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!data.exp || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

function requireRole(allowedRoles) {
  return (req, res, next) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const user = verifyToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Қызметкер аккаунтына кіру қажет' });
    }
    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({ error: 'Бұл бөлімге сіздің рөліңізге рұқсат жоқ' });
    }
    req.user = user;
    next();
  };
}

function normalizePhone(phone) {
  return String(phone || '').replace(/\s+/g, '').trim();
}

function computeRemainingMinutes(order) {
  const prep = Number(order.prep_minutes || order.prep_time || 15);
  if (order.status === 'ready' || order.status === 'delivered') {
    return 0;
  }
  const baseTimeRaw = order.preparing_at || order.accepted_at || order.updated_at || order.created_at;
  if (!baseTimeRaw) return prep;
  const baseMs = new Date(baseTimeRaw).getTime();
  if (Number.isNaN(baseMs)) return prep;
  const elapsedMinutes = Math.floor((Date.now() - baseMs) / 60000);
  return Math.max(0, prep - Math.max(0, elapsedMinutes));
}

function formatClientOrder(order) {
  const remainingMinutes = computeRemainingMinutes(order);
  const isReady = order.status === 'ready' || order.status === 'delivered';
  return {
    id: order.id,
    table_id: order.table_id,
    table_number: order.table_number || null,
    zone: order.zone || null,
    status: order.status,
    payment_status: order.payment_status || 'unpaid',
    prep_minutes: Number(order.prep_minutes || order.prep_time || 15),
    remaining_minutes: remainingMinutes,
    is_ready: isReady,
    ready_notification: isReady
      ? 'Тапсырысыңыз дайын! Официант қазір жеткізіп береді.'
      : null,
    items: (order.items || []).map((item) => ({
      id: item.id,
      menu_item_id: item.menu_item_id,
      dish_name: item.dish_name || item.name,
      category: item.category || null,
      quantity: item.quantity,
      unit_price: item.unit_price || item.price || 0,
      notes: item.notes || ''
    })),
    payment: order.payment
      ? {
          id: order.payment.id,
          provider: order.payment.provider || order.payment.method || 'kaspi_qr',
          amount: order.payment.amount || order.total_amount || 0,
          status: order.payment.status,
          external_ref: order.payment.external_ref || order.payment.reference || null
        }
      : null,
    created_at: order.created_at,
    updated_at: order.updated_at
  };
}

const DEFAULT_MENU_ITEMS = [
  {
    name: 'Бургер',
    category: 'Ыстық тағам',
    description: 'Шырынды котлет, ірімшік, балғын көкөністер және арнайы соус',
    image_url: '',
    price: 2200,
    cost: 1100,
    is_available: 1,
    prep_time_hint: 12
  },
  {
    name: 'Стейк',
    category: 'Ыстық тағам',
    description: 'Грильде пісірілген сиыр етінен стейк және тұздық',
    image_url: '',
    price: 4500,
    cost: 2400,
    is_available: 1,
    prep_time_hint: 18
  }
];

async function ensureSqliteUsersSchema() {
  if (db.driver !== 'sqlite') return;
  const columns = await all(`PRAGMA table_info(users)`);
  if (!Array.isArray(columns) || columns.length === 0) return;

  const hasUsername = columns.some((col) => col.name === 'username');
  if (!hasUsername) {
    await run(`ALTER TABLE users RENAME TO users_legacy_${Date.now()}`);
  }
}

async function initDatabase() {
  await ensureSqliteUsersSchema();

  if (fs.existsSync(SCHEMA_PATH)) {
    const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
    const statements = schemaSql
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const stmt of statements) {
      try {
        await run(stmt);
      } catch (err) {
        console.warn('Schema жолын өткізу:', err.message);
      }
    }
  }

  const staffSeed = [
    {
      username: 'admin',
      password: hashPassword('admin123'),
      full_name: 'Бас Администратор',
      role: 'admin'
    },
    {
      username: 'chef',
      password: hashPassword('chef123'),
      full_name: 'Бас Аспаз',
      role: 'chef'
    },
    {
      username: 'waiter',
      password: hashPassword('waiter123'),
      full_name: 'Официант №1',
      role: 'waiter'
    }
  ];

  for (const u of staffSeed) {
    await run(
      `INSERT OR IGNORE INTO users (username, password_hash, full_name, role) VALUES (?, ?, ?, ?)`,
      [u.username, u.password, u.full_name, u.role]
    );
  }

  for (const item of DEFAULT_MENU_ITEMS) {
    const existing = await get(`SELECT id FROM menu_items WHERE name = ?`, [item.name]);
    if (!existing) {
      await run(
        `INSERT INTO menu_items (name, category, description, image_url, price, cost, is_available, prep_time_hint)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.name,
          item.category,
          item.description,
          item.image_url,
          item.price,
          item.cost,
          item.is_available,
          item.prep_time_hint
        ]
      );
    }
  }
}

async function getOrderDetails(orderId) {
  const order = await get(
    `SELECT o.*, t.table_number, t.zone
     FROM orders o
     LEFT JOIN tables t ON o.table_id = t.id
     WHERE o.id = ?`,
    [orderId]
  );
  if (!order) return null;

  const items = await all(
    `SELECT oi.*, m.name AS dish_name, m.category
     FROM order_items oi
     LEFT JOIN menu_items m ON oi.menu_item_id = m.id
     WHERE oi.order_id = ?`,
    [orderId]
  );

  const payment = await get(
    `SELECT * FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1`,
    [orderId]
  );

  return {
    ...order,
    remaining_minutes: computeRemainingMinutes(order),
    items,
    payment: payment || null
  };
}

async function getAllOrdersWithDetails() {
  const rows = await all(`SELECT id FROM orders ORDER BY id DESC`);
  const list = [];
  for (const r of rows) {
    const full = await getOrderDetails(r.id);
    if (full) list.push(full);
  }
  return list;
}

// --- AUTH (тек қызметкерлер үшін: admin, chef, waiter) ---
app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Логин және пароль енгізіңіз' });
    }
    const user = await get(
      `SELECT id, username, full_name, role, is_active FROM users WHERE username = ? AND password_hash = ?`,
      [String(username).trim(), hashPassword(password)]
    );
    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'Логин немесе пароль қате' });
    }
    const token = signToken({
      id: user.id,
      username: user.username,
      role: user.role,
      full_name: user.full_name
    });
    res.json({ token, user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- КЛИЕНТ: ҮСТЕЛ ЖӘНЕ МӘЗІР ---
app.get('/api/table/:qrToken', async (req, res) => {
  try {
    const table = await get(`SELECT * FROM tables WHERE qr_token = ?`, [req.params.qrToken]);
    if (!table) return res.status(404).json({ error: 'Үстел табылмады' });
    res.json({ table });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/tables', async (req, res) => {
  try {
    const tables = await all(`SELECT * FROM tables ORDER BY table_number ASC`);
    res.json({ tables });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/menu', async (req, res) => {
  try {
    const items = await all(`SELECT * FROM menu_items ORDER BY category ASC, id ASC`);
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- КЛИЕНТ: ТІРКЕЛУСІЗ ТЕЛЕФОН НӨМІРІМЕН ТАПСЫРЫС БЕРУ ---
app.post('/api/orders', async (req, res) => {
  try {
    const { table_id, qr_token, customer_phone, customer_name, items } = req.body;
    const cleanPhone = normalizePhone(customer_phone);
    if (!cleanPhone || cleanPhone.length < 6) {
      return res.status(400).json({ error: 'Тапсырыс беру үшін телефон нөмірін енгізіңіз' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Себет бос болмауы керек' });
    }

    let resolvedTableId = table_id ? Number(table_id) : null;
    if (!resolvedTableId && qr_token) {
      const t = await get(`SELECT id FROM tables WHERE qr_token = ?`, [qr_token]);
      if (t) resolvedTableId = t.id;
    }

    let totalAmount = 0;
    const validatedItems = [];

    for (const raw of items) {
      const qty = Number(raw.quantity || 0);
      const dish = await get(`SELECT * FROM menu_items WHERE id = ?`, [Number(raw.menu_item_id)]);
      if (!dish) {
        return res.status(400).json({ error: `Тағам (ID=${raw.menu_item_id}) табылмады` });
      }
      if (!dish.is_available) {
        return res.status(400).json({ error: `"${dish.name}" қазір қолжетімсіз (Unavailable)` });
      }
      if (!Number.isInteger(qty) || qty <= 0) {
        return res.status(400).json({ error: 'Тағам саны дұрыс емес' });
      }
      totalAmount += Number(dish.price) * qty;
      validatedItems.push({
        menu_item_id: dish.id,
        name: dish.name,
        quantity: qty,
        unit_price: Number(dish.price),
        notes: String(raw.notes || '').trim()
      });
    }

    const orderRes = await run(
      `INSERT INTO orders (table_id, customer_phone, phone, customer_name, status, total_price, total_amount, payment_status)
       VALUES (?, ?, ?, ?, 'new', ?, ?, 'unpaid')`,
      [resolvedTableId, cleanPhone, cleanPhone, String(customer_name || '').trim(), totalAmount, totalAmount]
    );

    for (const it of validatedItems) {
      await run(
        `INSERT INTO order_items (order_id, menu_item_id, name, quantity, price, unit_price, subtotal, total_price, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderRes.lastID,
          it.menu_item_id,
          it.name,
          it.quantity,
          it.unit_price,
          it.unit_price,
          it.unit_price * it.quantity,
          it.unit_price * it.quantity,
          it.notes
        ]
      );
    }

    if (resolvedTableId) {
      await run(`UPDATE tables SET status = 'occupied' WHERE id = ? AND status != 'inactive'`, [
        resolvedTableId
      ]);
    }

    const created = await getOrderDetails(orderRes.lastID);

    // Аспаз бен админге жаңа тапсырыс туралы хабарлау
    io.emit('order:created', created);

    // Клиентке тек өзінің тапсырысын қайтарамыз
    res.status(201).json({ order: formatClientOrder(created) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Клиент өз тапсырыстарын тек өз телефон нөмірі арқылы бақылауы (басқа клиенттердің дерегі жоқ)
app.get('/api/orders/by-phone', async (req, res) => {
  try {
    const phone = normalizePhone(req.query.phone);
    if (!phone || phone.length < 6) {
      return res.status(400).json({ error: 'Өз телефон нөміріңізді енгізіңіз' });
    }
    const rows = await all(
      `SELECT id FROM orders
       WHERE customer_phone = ? OR phone = ?
       ORDER BY id DESC`,
      [phone, phone]
    );
    const orders = [];
    for (const r of rows) {
      const full = await getOrderDetails(r.id);
      if (full) orders.push(formatClientOrder(full));
    }
    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Клиент өз тапсырысының ID-і бойынша мәртебесі мен қалған минутын қарауы
app.get('/api/orders/:orderId/status', async (req, res) => {
  try {
    const orderId = Number(req.params.orderId);
    const full = await getOrderDetails(orderId);
    if (!full) return res.status(404).json({ error: 'Тапсырыс табылмады' });
    res.json({ order: formatClientOrder(full) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- KASPI QR ТӨЛЕМ АҒЫНЫ (тек сол клиент тапсырысы бойынша) ---
app.post('/api/payments/:orderId/initiate-kaspi', async (req, res) => {
  try {
    const orderId = Number(req.params.orderId);
    const order = await get(`SELECT * FROM orders WHERE id = ?`, [orderId]);
    if (!order) return res.status(404).json({ error: 'Тапсырыс табылмады' });

    const amount = Number(order.total_amount || order.total_price || 0);
    const externalRef = `KASPI-${order.id}-${Date.now()}`;

    await run(
      `INSERT INTO payments (order_id, provider, method, payment_method, amount, total_price, external_ref, reference, status)
       VALUES (?, 'kaspi_qr', 'kaspi_qr', 'kaspi_qr', ?, ?, ?, ?, 'pending')`,
      [order.id, amount, amount, externalRef, externalRef]
    );
    await run(
      `UPDATE orders SET payment_status = 'pending', payment_method = 'kaspi_qr', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [order.id]
    );

    const updated = await getOrderDetails(order.id);
    io.emit('order:updated', updated);

    const clientOrder = formatClientOrder(updated);
    res.json({
      payment: clientOrder.payment,
      order: clientOrder,
      kaspi_qr_payload: {
        provider: 'Kaspi QR',
        amount,
        reference: externalRef,
        note: 'Нақты мерчант API қосылғанда төлем webhook арқылы автоматты расталады'
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/payments/:orderId/confirm-kaspi', async (req, res) => {
  try {
    const orderId = Number(req.params.orderId);
    const order = await get(`SELECT * FROM orders WHERE id = ?`, [orderId]);
    if (!order) return res.status(404).json({ error: 'Тапсырыс табылмады' });

    await run(
      `UPDATE payments SET status = 'paid', paid_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE order_id = ? AND status = 'pending'`,
      [orderId]
    );
    await run(
      `UPDATE orders SET payment_status = 'paid', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [orderId]
    );

    const updated = await getOrderDetails(orderId);
    io.emit('order:updated', updated);
    res.json({ order: formatClientOrder(updated) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- ҚЫЗМЕТКЕРЛЕР: ТАПСЫРЫСТАР ЖӘНЕ МӘРТЕБЕЛЕР ---

// Аспаз және админ барлық тапсырыстарды көреді
app.get('/api/staff/orders', requireRole(['admin', 'chef', 'waiter']), async (req, res) => {
  try {
    const allOrders = await getAllOrdersWithDetails();
    if (req.user.role === 'waiter') {
      // Официантқа тек аспаз дайын (ready) еткен тапсырыстар шығады
      const readyOrders = allOrders.filter((o) => o.status === 'ready');
      return res.json({ orders: readyOrders });
    }
    res.json({ orders: allOrders });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Аспаз: тапсырысты қабылдау + дайындалу уақытын (минутпен) белгілеу
app.patch('/api/chef/orders/:id/accept', requireRole(['chef', 'admin']), async (req, res) => {
  try {
    const orderId = Number(req.params.id);
    const prepMinutes = Number(req.body.prep_minutes);
    if (!Number.isInteger(prepMinutes) || prepMinutes <= 0 || prepMinutes > 240) {
      return res.status(400).json({ error: 'Дайындалу уақытын минутпен дұрыс енгізіңіз (1–240)' });
    }
    const order = await get(`SELECT * FROM orders WHERE id = ?`, [orderId]);
    if (!order) return res.status(404).json({ error: 'Тапсырыс табылмады' });

    await run(
      `UPDATE orders
       SET status = 'accepted', prep_minutes = ?, prep_time = ?, chef_id = ?, accepted_by = ?, accepted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [prepMinutes, prepMinutes, req.user.id, req.user.id, orderId]
    );

    const updated = await getOrderDetails(orderId);
    io.emit('order:updated', updated);
    io.emit('order:client_progress', formatClientOrder(updated));
    res.json({ order: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Аспаз: дайындауды бастау (Preparing) немесе дайын деп белгілеу (Ready)
app.patch('/api/chef/orders/:id/status', requireRole(['chef', 'admin']), async (req, res) => {
  try {
    const orderId = Number(req.params.id);
    const { status, prep_minutes } = req.body;
    if (!['preparing', 'ready'].includes(status)) {
      return res.status(400).json({ error: 'Аспаз тек preparing немесе ready күйін орната алады' });
    }
    const order = await get(`SELECT * FROM orders WHERE id = ?`, [orderId]);
    if (!order) return res.status(404).json({ error: 'Тапсырыс табылмады' });

    const nextPrep = prep_minutes ? Number(prep_minutes) : Number(order.prep_minutes || 15);
    if (status === 'preparing') {
      await run(
        `UPDATE orders
         SET status = 'preparing', prep_minutes = ?, prep_time = ?, preparing_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [nextPrep, nextPrep, orderId]
      );
    } else {
      await run(
        `UPDATE orders
         SET status = 'ready', prep_minutes = ?, prep_time = ?, ready_notified = 1, ready_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [nextPrep, nextPrep, orderId]
      );
    }

    const updated = await getOrderDetails(orderId);
    io.emit('order:updated', updated);
    io.emit('order:client_progress', formatClientOrder(updated));

    // Дайын болған кезде официантқа және клиентке арнайы хабарлама жіберіледі
    if (status === 'ready') {
      io.emit('order:ready_for_waiter', updated);
      io.emit('order:ready_for_client', formatClientOrder(updated));
    }

    res.json({ order: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Официант: тек аспаз "ready" деп белгілеген тапсырысты жеткізілді (Delivered) деп белгілеу
app.patch('/api/waiter/orders/:id/deliver', requireRole(['waiter', 'admin']), async (req, res) => {
  try {
    const orderId = Number(req.params.id);
    const order = await get(`SELECT * FROM orders WHERE id = ?`, [orderId]);
    if (!order) return res.status(404).json({ error: 'Тапсырыс табылмады' });

    if (order.status !== 'ready') {
      return res.status(400).json({
        error: 'Тапсырысты жеткізілді деп белгілеу үшін алдымен аспаз "Дайын (Ready)" батырмасын басуы керек'
      });
    }

    await run(
      `UPDATE orders
       SET status = 'delivered', waiter_id = ?, delivered_by = ?, delivered_at = CURRENT_TIMESTAMP, completed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [req.user.id, req.user.full_name || req.user.username || String(req.user.id), orderId]
    );

    const updated = await getOrderDetails(orderId);
    io.emit('order:updated', updated);
    io.emit('order:delivered', updated);
    io.emit('order:client_progress', formatClientOrder(updated));
    res.json({ order: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- ҮСТЕЛДЕРДІ БРОНДАУ ---
app.get('/api/reservations/available', async (req, res) => {
  try {
    const { date, time_slot, guests } = req.query;
    if (!date || !time_slot) {
      return res.status(400).json({ error: 'Күн және уақыт слотын таңдаңыз' });
    }
    const minSeats = Number(guests || 1);
    const tables = await all(
      `SELECT * FROM tables
       WHERE status != 'inactive'
         AND seats >= ?
         AND id NOT IN (
           SELECT table_id FROM reservations
           WHERE reservation_date = ?
             AND time_slot = ?
             AND status IN ('pending', 'confirmed')
         )
       ORDER BY table_number ASC`,
      [minSeats, date, time_slot]
    );
    res.json({ tables });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/reservations', async (req, res) => {
  try {
    const { table_id, customer_name, customer_phone, guests_count, reservation_date, time_slot } = req.body;
    if (!table_id || !customer_name || !customer_phone || !reservation_date || !time_slot) {
      return res.status(400).json({ error: 'Брондау өрістерін толық толтырыңыз' });
    }
    const guests = Number(guests_count || 2);
    const table = await get(`SELECT * FROM tables WHERE id = ?`, [Number(table_id)]);
    if (!table || table.status === 'inactive') {
      return res.status(400).json({ error: 'Таңдалған үстел қолжетімсіз' });
    }
    if (guests > table.seats) {
      return res.status(400).json({ error: `Бұл үстелге ең көбі ${table.seats} қонақ сыяды` });
    }

    const conflict = await get(
      `SELECT id FROM reservations
       WHERE table_id = ?
         AND reservation_date = ?
         AND time_slot = ?
         AND status IN ('pending', 'confirmed')`,
      [table.id, String(reservation_date).trim(), String(time_slot).trim()]
    );
    if (conflict) {
      return res.status(409).json({ error: 'Бұл үстел таңдалған күн мен уақытқа брондалып қойған' });
    }

    const ins = await run(
      `INSERT INTO reservations (table_id, customer_name, customer_phone, guests_count, reservation_date, time_slot, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      [
        table.id,
        String(customer_name).trim(),
        normalizePhone(customer_phone),
        guests,
        String(reservation_date).trim(),
        String(time_slot).trim()
      ]
    );

    const created = await get(
      `SELECT r.*, t.table_number, t.zone FROM reservations r JOIN tables t ON r.table_id = t.id WHERE r.id = ?`,
      [ins.lastID]
    );
    io.emit('reservation:created', created);
    res.status(201).json({ reservation: created });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/reservations/by-phone', async (req, res) => {
  try {
    const phone = normalizePhone(req.query.phone);
    if (!phone) return res.status(400).json({ error: 'Телефон нөмірі қажет' });
    const rows = await all(
      `SELECT r.*, t.table_number, t.zone
       FROM reservations r
       JOIN tables t ON r.table_id = t.id
       WHERE r.customer_phone = ?
       ORDER BY r.id DESC`,
      [phone]
    );
    res.json({ reservations: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- АДМИНИСТРАТОР: МӘЗІР, БРОНДАУ, СТАТИСТИКА ЖӘНЕ БОЛЖАМ ---
app.post('/api/admin/menu', requireRole(['admin']), async (req, res) => {
  try {
    const { name, category, description, image_url, price, cost, is_available, prep_time_hint } = req.body;
    if (!name || !category || Number(price) <= 0) {
      return res.status(400).json({ error: 'Атауын, категориясын және бағасын дұрыс енгізіңіз' });
    }
    const ins = await run(
      `INSERT INTO menu_items (name, category, description, image_url, price, cost, is_available, prep_time_hint)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        String(name).trim(),
        String(category).trim(),
        String(description || '').trim(),
        String(image_url || '').trim(),
        Number(price),
        Number(cost || 0),
        is_available === false || is_available === 0 ? 0 : 1,
        Number(prep_time_hint || 15)
      ]
    );
    const item = await get(`SELECT * FROM menu_items WHERE id = ?`, [ins.lastID]);
    io.emit('menu:updated');
    res.status(201).json({ item });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/admin/menu/:id', requireRole(['admin']), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await get(`SELECT * FROM menu_items WHERE id = ?`, [id]);
    if (!existing) return res.status(404).json({ error: 'Тағам табылмады' });

    const name = req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
    const category =
      req.body.category !== undefined ? String(req.body.category).trim() : existing.category;
    const description =
      req.body.description !== undefined ? String(req.body.description).trim() : existing.description;
    const image_url =
      req.body.image_url !== undefined ? String(req.body.image_url).trim() : existing.image_url;
    const price = req.body.price !== undefined ? Number(req.body.price) : existing.price;
    const cost = req.body.cost !== undefined ? Number(req.body.cost) : existing.cost;
    const is_available =
      req.body.is_available !== undefined ? (req.body.is_available ? 1 : 0) : existing.is_available;
    const prep_time_hint =
      req.body.prep_time_hint !== undefined
        ? Number(req.body.prep_time_hint)
        : existing.prep_time_hint;

    await run(
      `UPDATE menu_items
       SET name = ?, category = ?, description = ?, image_url = ?, price = ?, cost = ?, is_available = ?, prep_time_hint = ?
       WHERE id = ?`,
      [name, category, description, image_url, price, cost, is_available, prep_time_hint, id]
    );
    const item = await get(`SELECT * FROM menu_items WHERE id = ?`, [id]);
    io.emit('menu:updated');
    res.json({ item });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/admin/menu/:id', requireRole(['admin']), async (req, res) => {
  try {
    const id = Number(req.params.id);
    await run(`DELETE FROM menu_items WHERE id = ?`, [id]);
    io.emit('menu:updated');
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/reservations', requireRole(['admin']), async (req, res) => {
  try {
    const reservations = await all(
      `SELECT r.*, t.table_number, t.zone, t.status AS table_status
       FROM reservations r
       JOIN tables t ON r.table_id = t.id
       ORDER BY r.id DESC`
    );
    res.json({ reservations });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/admin/reservations/:id', requireRole(['admin']), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status } = req.body;
    if (!['confirmed', 'rejected', 'cancelled'].includes(status)) {
      return res.status(400).json({ error: 'Қате брондау мәртебесі' });
    }
    const r = await get(`SELECT * FROM reservations WHERE id = ?`, [id]);
    if (!r) return res.status(404).json({ error: 'Брондау табылмады' });

    await run(`UPDATE reservations SET status = ? WHERE id = ?`, [status, id]);
    if (status === 'confirmed') {
      await run(`UPDATE tables SET status = 'reserved' WHERE id = ? AND status != 'inactive'`, [
        r.table_id
      ]);
    }
    const updated = await get(
      `SELECT r.*, t.table_number, t.zone FROM reservations r JOIN tables t ON r.table_id = t.id WHERE r.id = ?`,
      [id]
    );
    io.emit('reservation:updated', updated);
    res.json({ reservation: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/admin/tables/:id/status', requireRole(['admin']), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status } = req.body;
    if (!['free', 'occupied', 'reserved', 'inactive'].includes(status)) {
      return res.status(400).json({ error: 'Қате үстел мәртебесі' });
    }
    await run(`UPDATE tables SET status = ? WHERE id = ?`, [status, id]);
    const table = await get(`SELECT * FROM tables WHERE id = ?`, [id]);
    res.json({ table });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ТЕК АДМИНИСТРАТОРҒА: тапсырыстар саны, құны/түсімі және жеткізілген тапсырыстар тізімі
app.get('/api/admin/stats', requireRole(['admin']), async (req, res) => {
  try {
    const totalOrdersRow = await get(
      `SELECT COUNT(*) AS cnt,
              COUNT(DISTINCT COALESCE(customer_phone, phone)) AS unique_customers,
              COALESCE(SUM(COALESCE(total_amount, total_price, 0)), 0) AS revenue
       FROM orders
       WHERE status != 'cancelled'`
    );
    const deliveredOrdersRow = await get(
      `SELECT COUNT(*) AS delivered_cnt,
              COALESCE(SUM(COALESCE(total_amount, total_price, 0)), 0) AS delivered_revenue
       FROM orders
       WHERE status = 'delivered'`
    );
    const deliveredOrders = await all(
      `SELECT o.id, o.table_id, t.table_number, o.customer_name, o.customer_phone,
              COALESCE(o.total_amount, o.total_price, 0) AS total_amount,
              o.payment_status, o.delivered_by, o.delivered_at, o.created_at
       FROM orders o
       LEFT JOIN tables t ON o.table_id = t.id
       WHERE o.status = 'delivered'
       ORDER BY o.delivered_at DESC NULLS LAST, o.id DESC
       LIMIT 50`
    );
    const topDishes = await all(
      `SELECT m.id, m.name, m.category,
              COALESCE(SUM(oi.quantity), 0) AS sold_qty,
              COALESCE(SUM(oi.quantity * COALESCE(oi.unit_price, oi.price, m.price, 0)), 0) AS sold_amount
       FROM menu_items m
       LEFT JOIN order_items oi ON m.id = oi.menu_item_id
       LEFT JOIN orders o ON oi.order_id = o.id AND o.status != 'cancelled'
       GROUP BY m.id
       ORDER BY sold_qty DESC, m.id ASC`
    );
    const dailySales = await all(
      `SELECT DATE(created_at) AS day,
              COUNT(*) AS orders_count,
              COALESCE(SUM(COALESCE(total_amount, total_price, 0)), 0) AS revenue
       FROM orders
       WHERE status != 'cancelled'
       GROUP BY DATE(created_at)
       ORDER BY day ASC
       LIMIT 7`
    );
    res.json({
      total_orders: totalOrdersRow.cnt,
      unique_customers: totalOrdersRow.unique_customers,
      total_revenue: totalOrdersRow.revenue,
      delivered_orders_count: deliveredOrdersRow.delivered_cnt,
      delivered_revenue: deliveredOrdersRow.delivered_revenue,
      delivered_orders: deliveredOrders,
      top_dishes: topDishes,
      daily_sales: dailySales
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ТЕК АДМИНИСТРАТОРҒА: келесі аптадағы тағам сұранысын болжау
app.get('/api/admin/forecast', requireRole(['admin']), async (req, res) => {
  try {
    const rows = await all(
      `SELECT m.id, m.name, m.category, COALESCE(SUM(oi.quantity), 0) AS current_sold
       FROM menu_items m
       LEFT JOIN order_items oi ON m.id = oi.menu_item_id
       LEFT JOIN orders o ON oi.order_id = o.id AND o.status != 'cancelled'
       GROUP BY m.id
       ORDER BY m.id ASC`
    );

    const forecast = rows.map((r, idx) => {
      const baselineWeekly = r.current_sold > 0 ? r.current_sold : 14 + ((idx * 5) % 18);
      const factor =
        r.category === 'Ыстық тағам' ? 1.18 : r.category === 'Сусын' ? 1.12 : 1.05;
      const predictedNextWeek = Math.max(5, Math.round(baselineWeekly * factor));
      const diffPct = Math.round(((predictedNextWeek - baselineWeekly) / baselineWeekly) * 100);
      const demandLevel = diffPct >= 12 ? 'Жоғары' : diffPct >= 0 ? 'Орташа' : 'Төмен';

      return {
        dish_id: r.id,
        dish_name: r.name,
        category: r.category,
        baseline_week: baselineWeekly,
        predicted_next_week: predictedNextWeek,
        change_pct: diffPct,
        demand_level: demandLevel
      };
    });

    res.json({ forecast });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

io.on('connection', (socket) => {
  socket.emit('connected', { ok: true });
});

initDatabase()
  .then(() => {
    server.listen(PORT, () => {
      console.log(
        `Restaurant Management System сервері http://localhost:${PORT} адресінде іске қосылды (driver: ${db.driver})`
      );
    });
  })
  .catch((err) => {
    console.error('Дерекқорды баптау қатесі:', err);
    process.exit(1);
  });