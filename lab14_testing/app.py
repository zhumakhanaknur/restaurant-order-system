from flask import Flask, jsonify, request

app = Flask(__name__)

# Мейрамхананың бастапқы тағамдар тізімі (бағасы, өзіндік құны, таза пайдасы, статусы)
menu_items = [
    {
        "id": 1,
        "name": "Сырлы бургер",
        "price": 2500,
        "cost": 1100,
        "profit": 1400,
        "status": "Қолжетімді",
    },
    {
        "id": 2,
        "name": "Сиыр етінен лағман",
        "price": 2200,
        "cost": 950,
        "profit": 1250,
        "status": "Қолжетімді",
    },
    {
        "id": 3,
        "name": "Цезарь салаты",
        "price": 2800,
        "cost": 1200,
        "profit": 1600,
        "status": "Қолжетімді",
    },
]

orders = []


@app.get("/api/menu")
def get_menu():
  return jsonify(menu_items), 200


@app.get("/api/menu/<int:item_id>")
def get_menu_item(item_id):
  item = next((m for m in menu_items if m["id"] == item_id), None)
  if not item:
    return jsonify({"error": "Тағам табылмады"}), 404
  return jsonify(item), 200


@app.post("/api/menu")
def add_menu_item():
  data = request.get_json(silent=True) or {}
  if "name" not in data or "price" not in data:
    return jsonify({"error": "name және price міндетті"}), 400

  price = data["price"]
  cost = data.get("cost", int(price * 0.45))
  profit = price - cost
  new_id = max([m["id"] for m in menu_items], default=0) + 1

  new_item = {
      "id": new_id,
      "name": data["name"],
      "price": price,
      "cost": cost,
      "profit": profit,
      "status": data.get("status", "Қолжетімді"),
  }
  menu_items.append(new_item)
  return jsonify(new_item), 201


@app.patch("/api/menu/<int:item_id>/status")
def update_item_status(item_id):
  item = next((m for m in menu_items if m["id"] == item_id), None)
  if not item:
    return jsonify({"error": "Тағам табылмады"}), 404

  data = request.get_json(silent=True) or {}
  valid_statuses = ["Қолжетімді", "Уақытша қолжетімсіз"]
  if data.get("status") not in valid_statuses:
    return jsonify({"error": "Қате статус"}), 400

  item["status"] = data["status"]
  return jsonify(item), 200


@app.delete("/api/menu/<int:item_id>")
def delete_menu_item(item_id):
  global menu_items
  item = next((m for m in menu_items if m["id"] == item_id), None)
  if not item:
    return jsonify({"error": "Тағам табылмады"}), 404

  menu_items = [m for m in menu_items if m["id"] != item_id]
  return jsonify({"message": "Тағам өшірілді"}), 200


@app.post("/api/orders")
def create_order():
  data = request.get_json(silent=True) or {}
  order_type = data.get("order_type", "Мейрамхана ішінде")
  payment_method = data.get("payment_method", "Kaspi QR")
  item_ids = data.get("item_ids", [])

  if not item_ids:
    return jsonify({"error": "Кемінде бір тағам таңдалуы керек"}), 400

  selected_items = [m for m in menu_items if m["id"] in item_ids]
  if not selected_items:
    return jsonify({"error": "Таңдалған тағамдар табылмады"}), 404

  for item in selected_items:
    if item["status"] == "Уақытша қолжетімсіз":
      return jsonify({"error": f"{item['name']} уақытша қолжетімсіз"}), 400

  total_amount = sum(m["price"] for m in selected_items)
  new_order = {
      "id": len(orders) + 1,
      "order_type": order_type,
      "payment_method": payment_method,
      "status": "Қабылданды",
      "total": total_amount,
  }
  orders.append(new_order)
  return jsonify(new_order), 201


if __name__ == "__main__":
  app.run(host="127.0.0.1", port=5000, debug=True)