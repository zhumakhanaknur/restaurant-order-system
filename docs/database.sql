-- 1. Ескі кестелерді толығымен тазарту (жою)
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS dishes;
DROP TABLE IF EXISTS users;

-- 2. Қолданушылар кестесі
CREATE TABLE users (
    user_id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT UNIQUE NOT NULL,
    role TEXT NOT NULL
);

-- 3. Тағамдар кестесі (Меню)
CREATE TABLE dishes (
    dish_id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    price REAL NOT NULL CHECK (price > 0),
    category TEXT NOT NULL,
    is_available INTEGER DEFAULT 1
);

-- 4. Тапсырыстар кестесі
CREATE TABLE orders (
    order_id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INT,
    table_number INT NOT NULL,
    total_amount REAL DEFAULT 0.00,
    status TEXT DEFAULT 'Pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(user_id)
);

-- 5. Тапсырыс құрамындағы тағамдар (Байланыс кестесі)
CREATE TABLE order_items (
    item_id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INT,
    dish_id INT,
    quantity INT NOT NULL CHECK (quantity > 0),
    price REAL NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE,
    FOREIGN KEY (dish_id) REFERENCES dishes(dish_id)
);

-- 6. Төлемдер кестесі
CREATE TABLE payments (
    payment_id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INT,
    amount REAL NOT NULL,
    payment_type TEXT NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE
);

-- 7. Бастапқы мәліметтерді енгізу (INSERT)
INSERT INTO users (name, phone, role) VALUES 
('Ақнур', '+77011234567', 'Client'),
('Арман аспаз', '+77029876543', 'Cook'),
('Дана админ', '+77055554433', 'Admin');

INSERT INTO dishes (dish_id, name, price, category, is_available) VALUES
(1, 'Бургер', 1000, 'Фастфуд', 1),
(2, 'Донер', 1000, 'Фастфуд', 1),
(3, 'Манты', 1000, 'Негізгі тағам', 1),
(4, 'Кока-Кола 0.5', 500, 'Сусын', 1);

INSERT INTO orders (user_id, table_number, total_amount, status) VALUES 
(1, 4, 4800.00, 'New');

INSERT INTO order_items (order_id, dish_id, quantity, price) VALUES 
(1, 1, 1, 2500.00),
(1, 3, 4, 500.00);

INSERT INTO payments (order_id, amount, payment_type) VALUES 
(1, 4800.00, 'Kaspi QR');