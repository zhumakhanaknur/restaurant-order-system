import sqlite3

conn = sqlite3.connect("restaurant.db")
cur = conn.cursor()

# Қосылатын тапсырыстар: (user_id, table_number, total_amount, status, created_at)
sample_orders = [
    (1, 2, 3200.0, "Completed", "2026-11-16 13:10:00"),
    (1, 5, 6400.0, "Completed", "2026-11-17 14:20:00"),
    (1, 1, 2500.0, "Completed", "2026-11-18 15:05:00"),
    (1, 6, 7800.0, "Completed", "2026-11-19 18:45:00"),
    (1, 3, 5100.0, "Completed", "2026-11-20 19:30:00"),
    (1, 7, 9200.0, "Completed", "2026-11-21 20:15:00"),
]

# Егер қосымша жазбалар әлі қосылмаған болса ғана қосамыз
existing_count = cur.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
if existing_count <= 1:
  cur.executemany(
      """
        INSERT INTO orders (user_id, table_number, total_amount, status, created_at)
        VALUES (?, ?, ?, ?, ?)
        """,
      sample_orders,
  )
  conn.commit()
  print("Жаңа тапсырыстар сәтті қосылды.")
else:
  print(f"Кестеде қазір {existing_count} жазба бар.")

rows = cur.execute(
    "SELECT order_id, table_number, total_amount, created_at FROM orders"
).fetchall()
for r in rows:
  print(r)

conn.close()