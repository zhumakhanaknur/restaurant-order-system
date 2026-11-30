const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// SQLite деректер қорына жол
const dbPath = path.resolve(__dirname, 'restaurant.db');

const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Деректер қорына қосылу қатесі:', err.message);
    } else {
        console.log('SQLite деректер қорына сәтті қосылды.');
        
        // Тағамдар кестесін автоматты түрде құру
        db.run(`CREATE TABLE IF NOT EXISTS dishes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            price REAL NOT NULL,
            category TEXT
        )`, (err) => {
            if (!err) {
                // Тест үшін бір тағам қосып көрейік (егер бос болса)
                db.run(`INSERT OR IGNORE INTO dishes (id, name, price, category) VALUES (1, 'Пицца Маргерита', 2500, 'Пицца')`);
            }
        });

        // Тапсырыстар кестесін автоматты түрде құру
        db.run(`CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            total_price REAL NOT NULL,
            status TEXT DEFAULT 'Pending'
        )`);
    }
});

module.exports = db;
