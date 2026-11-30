import sqlite3

# Деректер базасын жадта құру
conn = sqlite3.connect(":memory:")
cursor = conn.cursor()

cursor.execute("""
CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    username TEXT,
    password TEXT
)
""")

cursor.execute("INSERT INTO users (username, password) VALUES ('student', '12345')")
cursor.execute("INSERT INTO users (username, password) VALUES ('admin', 'admin123')")
conn.commit()

print("--- ЖҮЙЕГЕ КІРУ (Қауіпсіз нұсқа) ---")

username = input("Логин енгізіңіз: ")
password = input("Пароль енгізіңіз: ")

# ҚАУІПСІЗ СҰРАНЫС (параметрленген ? таңбалары арқылы)
query = "SELECT * FROM users WHERE username = ? AND password = ?"

cursor.execute(query, (username, password))
result = cursor.fetchone()

if result:
    print("\n Жүйеге кіру сәтті орындалды!")
    print("Пайдаланушы:", result[1])
else:
    print("\n Логин немесе пароль қате!")

conn.close()