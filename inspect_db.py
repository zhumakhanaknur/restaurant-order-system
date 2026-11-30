import sqlite3

conn = sqlite3.connect("restaurant.db")
cur = conn.cursor()

tables = [
    t[0]
    for t in cur.execute(
        "SELECT name FROM sqlite_master WHERE type='table'"
    ).fetchall()
]
print("Tables:", tables)

for t in tables:
  print(f"\n=== {t} ===")
  cols = cur.execute(f"PRAGMA table_info({t})").fetchall()
  print("Columns:", [c[1] for c in cols])
  rows = cur.execute(f"SELECT * FROM {t} LIMIT 5").fetchall()
  for r in rows:
    print(r)