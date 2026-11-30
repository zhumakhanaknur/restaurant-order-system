-- 1. Барлық тағамдарды бағасы бойынша кему тәртібімен шығару
SELECT name, price, category, is_available 
FROM dishes 
ORDER BY price DESC;

-- 2. Клиенттер мен олардың тапсырыстарын байланыстырып шығару (total_amount қолданылды)
SELECT u.name AS client_name, o.order_id, o.table_number, o.total_amount, o.status 
FROM orders o 
JOIN users u ON o.user_id = u.user_id;

-- 3. Әр категория бойынша тағамдардың орташа бағасын есептеу
SELECT category, AVG(price) AS average_price 
FROM dishes 
GROUP BY category;

-- 4. Тапсырыс ішіндегі тағамдарды көру (Join арқылы)
SELECT o.order_id, d.name AS dish_name, oi.quantity, oi.price 
FROM order_items oi
JOIN dishes d ON oi.dish_id = d.dish_id
JOIN orders o ON oi.order_id = o.order_id;

-- Бағасы 1000-нан асатын тағамдарды шығару
SELECT name, price, category, is_available 
FROM dishes 
WHERE price <= 1000 
ORDER BY price DESC;













