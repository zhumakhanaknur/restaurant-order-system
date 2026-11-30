-- SQLite
-- 1. Барлық тағамдарды бағасы бойынша кему тәртібімен шығару
SELECT name, price, category, is_available 
FROM dishes 
ORDER BY price DESC;

-- 2. Клиенттер мен олардың тапсырыстарын байланыстырып шығару
SELECT u.name AS client_name, o.order_id, o.total_price, o.status 
FROM orders o 
JOIN users u ON o.user_id = u.user_id;

-- 3. Әр категория бойынша тағамдардың орташа бағасын есептеу
SELECT category, AVG(price) AS average_price 
FROM dishes 
GROUP BY category;