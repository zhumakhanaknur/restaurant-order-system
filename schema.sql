PRAGMA foreign_keys = ON;

-- 1. Қызметкерлер (Admin, Waiter, Chef)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'waiter', 'chef')),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 2. Мейрамхана үстелдері (әрқайсысында жеке QR токені бар)
CREATE TABLE IF NOT EXISTS tables (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_number INTEGER NOT NULL UNIQUE,
  seats INTEGER NOT NULL DEFAULT 4,
  zone TEXT NOT NULL DEFAULT 'Негізгі зал',
  qr_token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'free' CHECK (status IN ('free', 'occupied', 'reserved', 'inactive'))
);

-- 3. Мәзір тағамдары
CREATE TABLE IF NOT EXISTS menu_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL CHECK (price > 0),
  cost INTEGER NOT NULL DEFAULT 0 CHECK (cost >= 0),
  is_available INTEGER NOT NULL DEFAULT 1,
  prep_time_hint INTEGER NOT NULL DEFAULT 15,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 4. Тапсырыстар (клиент тіркелмей, телефон нөмірімен береді)
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_id INTEGER,
  customer_phone TEXT NOT NULL,
  customer_name TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK (
    status IN ('new', 'accepted', 'preparing', 'ready', 'delivered', 'cancelled')
  ),
  prep_minutes INTEGER,
  total_amount INTEGER NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (
    payment_status IN ('unpaid', 'pending', 'paid', 'failed')
  ),
  accepted_by INTEGER,
  delivered_by INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (table_id) REFERENCES tables(id) ON DELETE SET NULL,
  FOREIGN KEY (accepted_by) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (delivered_by) REFERENCES users(id) ON DELETE SET NULL
);

-- 5. Тапсырыс ішіндегі тағамдар
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  menu_item_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  notes TEXT DEFAULT '',
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (menu_item_id) REFERENCES menu_items(id)
);

-- 6. Kaspi QR төлемдері
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  provider TEXT NOT NULL DEFAULT 'kaspi_qr',
  amount INTEGER NOT NULL CHECK (amount >= 0),
  external_ref TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'paid', 'failed', 'expired')
  ),
  paid_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

-- 7. Үстелдерді алдын ала брондау
CREATE TABLE IF NOT EXISTS reservations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_id INTEGER NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  guests_count INTEGER NOT NULL CHECK (guests_count > 0),
  reservation_date TEXT NOT NULL,
  time_slot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'confirmed', 'rejected', 'cancelled')
  ),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (table_id) REFERENCES tables(id) ON DELETE CASCADE
);

-- Бастапқы үстелдер (QR токендерімен)
INSERT OR IGNORE INTO tables (table_number, seats, zone, qr_token, status) VALUES
  (1, 2, 'Терезе жаны', 'qr-table-01-a1b2', 'free'),
  (2, 4, 'Негізгі зал', 'qr-table-02-c3d4', 'free'),
  (3, 4, 'Негізгі зал', 'qr-table-03-e5f6', 'free'),
  (4, 6, 'VIP аймақ', 'qr-table-04-g7h8', 'free'),
  (5, 2, 'Терраса', 'qr-table-05-i9j0', 'free');

-- Бастапқы мәзір тағамдары
INSERT OR IGNORE INTO menu_items (id, name, category, description, image_url, price, cost, is_available, prep_time_hint) VALUES
  (1, 'Бешбармақ', 'Ыстық тағам', 'Жылқы еті, қамыр және дәстүрлі сорпа қосылған ұлттық тағам', 'https://images.unsplash.com/photo-1544025162-d76694265947?w=600', 3600, 1700, 1, 20),
  (2, 'Лағман', 'Ыстық тағам', 'Қолдан созылған кеспе, шырынды сиыр еті мен көкөністер', 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?w=600', 2300, 950, 1, 15),
  (3, 'Цезарь тауық етімен', 'Салат', 'Айсберг салаты, гриль тауық төсі, черри қызанағы және цезарь соусы', 'https://images.unsplash.com/photo-1546793665-c74683fd339c?w=600', 1950, 800, 1, 10),
  (4, 'Цитрус лимонад', 'Сусын', 'Жаңа сығылған апельсин, лимон және жалбыз қосылған салқын сусын', 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=600', 1100, 350, 1, 5),
  (5, 'Медовик', 'Десерт', 'Бал қосылған нәзік қабатты торт және қаймақ кремі', 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?w=600', 1450, 550, 1, 8);