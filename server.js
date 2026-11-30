const express = require('express');
const db = require('./db');

const app = express();
app.use(express.json());

// ==========================================
// 1. ТАҒАМДАР (DISHES) ОПЕРАЦИЯЛАРЫ
// ==========================================

// Барлық тағамдарды алу (GET)
app.get('/api/dishes', (req, res) => {
    const query = "SELECT * FROM dishes";
    db.all(query, [], (err, rows) => {
        if (err) {
            return res.status(500).json({ message: "Сервер қатесі", error: err.message });
        }
        res.json(rows);
    });
});

// 1. Орташа бағадан ЖОҒАРЫ тағамдарды шығару (GET)
app.get('/api/dishes/above-average', (req, res) => {
    const query = `
        SELECT * FROM dishes 
        WHERE price > (SELECT AVG(price) FROM dishes)
    `;
    db.all(query, [], (err, rows) => {
        if (err) {
            return res.status(500).json({ message: "Сервер қатесі", error: err.message });
        }
        res.json({
            message: "Орташа бағадан қымбат (жоғары) тағамдар",
            dishes: rows
        });
    });
});

// 2. Орташа бағадан ТӨМЕН тағамдарды шығару (GET)
app.get('/api/dishes/below-average', (req, res) => {
    const query = `
        SELECT * FROM dishes 
        WHERE price < (SELECT AVG(price) FROM dishes)
    `;
    db.all(query, [], (err, rows) => {
        if (err) {
            return res.status(500).json({ message: "Сервер қатесі", error: err.message });
        }
        res.json({
            message: "Орташа бағадан арзан (төмен) тағамдар",
            dishes: rows
        });
    });
});

// 3. Дәл ОРТАША БАҒАҒА ТЕҢ тағамдарды шығару (GET)
app.get('/api/dishes/exact-average', (req, res) => {
    const query = `
        SELECT * FROM dishes 
        WHERE price = (SELECT ROUND(AVG(price), 2) FROM dishes)
    `;
    db.all(query, [], (err, rows) => {
        if (err) {
            return res.status(500).json({ message: "Сервер қатесі", error: err.message });
        }
        res.json({
            message: "Дәл орташа бағаға сай тағамдар",
            dishes: rows
        });
    });
});

// Тек тағамдардың аттарын ғана шығару (GET)
app.get('/api/dishes/names', (req, res) => {
    const query = "SELECT name FROM dishes";
    db.all(query, [], (err, rows) => {
        if (err) {
            return res.status(500).json({ message: "Сервер қатесі", error: err.message });
        }
        res.json(rows);
    });
});

// Тек тағамдардың бағаларын ғана шығару (GET)
app.get('/api/dishes/prices', (req, res) => {
    const query = "SELECT price FROM dishes";
    db.all(query, [], (err, rows) => {
        if (err) {
            return res.status(500).json({ message: "Сервер қатесі", error: err.message });
        }
        res.json(rows);
    });
});
// Тек тағамдардың категорияларын ғана шығару (Қайталанбайтын тізім)
app.get('/api/dishes/categories', (req, res) => {
    const query = "SELECT DISTINCT category FROM dishes";
    
    db.all(query, [], (err, rows) => {
        if (err) {
            return res.status(500).json({ message: "Сервер қатесі", error: err.message });
        }
        res.json(rows);
    });
});
// ID бойынша тағамды алу (GET) - ЕҢ СОҢЫНДА ТҰРУЫ ТИІС
app.get('/api/dishes/:id', (req, res) => {
    const { id } = req.params;
    const query = "SELECT * FROM dishes WHERE id = ?";
    db.get(query, [id], (err, row) => {
        if (err) {
            return res.status(500).json({ message: "Сервер қатесі", error: err.message });
        }
        if (!row) {
            return res.status(404).json({ message: "Мұндай ID бар тағам табылмады" });
        }
        res.json(row);
    });
});

// Жаңа тағам қосу (POST)
app.post('/api/dishes', (req, res) => {
    const { name, price, category } = req.body;
    const query = "INSERT INTO dishes (name, price, category) VALUES (?, ?, ?)";
    
    db.run(query, [name, price, category], function(err) {
        if (err) {
            return res.status(500).json({ message: "Тағам қосу қатесі", error: err.message });
        }
        res.status(201).json({
            id: this.lastID,
            name,
            price,
            category
        });
    });
});

// Тағам ақпаратын жаңарту (PUT)
app.put('/api/dishes/:id', (req, res) => {
    const { id } = req.params;
    const { name, price, category } = req.body;
    const query = "UPDATE dishes SET name = ?, price = ?, category = ? WHERE id = ?";
    
    db.run(query, [name, price, category, id], function(err) {
        if (err) {
            return res.status(500).json({ message: "Тағамды жаңарту қатесі", error: err.message });
        }
        if (this.changes === 0) {
            return res.status(404).json({ message: "Мұндай ID бар тағам табылмады" });
        }
        res.json({ message: "Тағам сәтті жаңартылды" });
    });
});

// Тағамды өшіру (DELETE)
app.delete('/api/dishes/:id', (req, res) => {
    const { id } = req.params;
    const query = "DELETE FROM dishes WHERE id = ?";
    
    db.run(query, [id], function(err) {
        if (err) {
            return res.status(500).json({ message: "Тағамды өшіру қатесі", error: err.message });
        }
        if (this.changes === 0) {
            return res.status(404).json({ message: "Мұндай ID бар тағам табылмады" });
        }
        res.json({ message: "Тағам сәтті жойылды" });
    });
});


// ==========================================
// 2. ТАПСЫРЫСТАР (ORDERS) ОПЕРАЦИЯЛАРЫ
// ==========================================

// Барлық тапсырыстарды алу (GET)
app.get('/api/orders', (req, res) => {
    const query = "SELECT * FROM orders";
    db.all(query, [], (err, rows) => {
        if (err) {
            return res.status(500).json({ message: "Сервер қатесі", error: err.message });
        }
        res.json(rows);
    });
});

// Жаңа тапсырыс қосу (POST)
app.post('/api/orders', (req, res) => {
    const { user_id, total_price, status } = req.body;
    const query = "INSERT INTO orders (user_id, total_price, status) VALUES (?, ?, ?)";
    
    db.run(query, [user_id, total_price, status || 'Pending'], function(err) {
        if (err) {
            return res.status(500).json({ message: "Тапсырыс қосу кезінде қате", error: err.message });
        }
        res.status(201).json({
            id: this.lastID,
            user_id,
            total_price,
            status: status || 'Pending'
        });
    });
});

// Тапсырысты өшіру (DELETE)
app.delete('/api/orders/:id', (req, res) => {
    const { id } = req.params;
    const query = "DELETE FROM orders WHERE id = ?";
    
    db.run(query, [id], function(err) {
        if (err) {
            return res.status(500).json({ message: "Тапсырысты өшіру кезінде қате", error: err.message });
        }
        if (this.changes === 0) {
            return res.status(404).json({ message: "Мұндай ID бар тапсырыс табылмады" });
        }
        res.json({ message: `ID: ${id} болатын тапсырыс сәтті өшірілді` });
    });
});
// Категория бойынша тағамдарды сүзіп шығару (Мысалы: /api/dishes/category/Сусын немесе /api/dishes/category/Пицца)
app.get('/api/dishes/category/:categoryName', (req, res) => {
    const { categoryName } = req.params;
    
    // Деректер базасынан берілген категорияға сәйкес келетіндерді іздеу
    const query = "SELECT * FROM dishes WHERE category = ?";
    
    db.all(query, [categoryName], (err, rows) => {
        if (err) {
            return res.status(500).json({ message: "Сервер қатесі", error: err.message });
        }
        if (rows.length === 0) {
            return res.status(404).json({ message: `"${categoryName}" категориясы бойынша тағамдар табылмады` });
        }
        res.json(rows);
    });
});

// Серверді іске қосу (Тек бір рет соңында тұрады)
app.listen(3000, () => {
    console.log("API сервері жұмыс істеп тұр: http://localhost:3000");
});