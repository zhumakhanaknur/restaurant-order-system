from app import app, menu_items, orders
import pytest


@pytest.fixture
def client():
  app.config["TESTING"] = True
  # Әр тест алдында бастапқы күйді қалпына келтіру
  menu_items.clear()
  menu_items.extend([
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
  ])
  orders.clear()
  with app.test_client() as client:
    yield client


# Тест 1: мәзірдегі тағамдар тізімін алу
def test_get_menu(client):
  response = client.get("/api/menu")
  assert response.status_code == 200
  assert len(response.json) == 3


# Тест 2: ID бойынша тағамды табу
def test_get_menu_item(client):
  response = client.get("/api/menu/1")
  assert response.status_code == 200
  assert response.json["name"] == "Сырлы бургер"
  assert response.json["price"] == 2500


# Тест 3: жоқ тағамды іздеу (404)
def test_menu_item_not_found(client):
  response = client.get("/api/menu/999")
  assert response.status_code == 404


# Тест 4: жаңа тағам қосу (201)
def test_add_menu_item(client):
  response = client.post(
      "/api/menu",
      json={"name": "Паста Карбонара", "price": 2900, "cost": 1300},
  )
  assert response.status_code == 201
  assert response.json["name"] == "Паста Карбонара"
  assert response.json["profit"] == 1600


# Тест 5: қате/бос деректермен тағам қосу (400)
def test_add_invalid_menu_item(client):
  response = client.post("/api/menu", json={})
  assert response.status_code == 400


# Тест 6: ингредиент таусылғанда статусты ауыстыру және тапсырыс статусы
def test_unavailable_status_and_order(client):
  patch_res = client.patch(
      "/api/menu/2/status", json={"status": "Уақытша қолжетімсіз"}
  )
  assert patch_res.status_code == 200
  assert patch_res.json["status"] == "Уақытша қолжетімсіз"

  order_res = client.post(
      "/api/orders",
      json={
          "order_type": "Мейрамхана ішінде",
          "payment_method": "Kaspi QR",
          "item_ids": [1],
      },
  )
  assert order_res.status_code == 201
  assert order_res.json["status"] == "Қабылданды"
  assert order_res.json["total"] == 2500


# Тест 7: тағамды өшіру (200)
def test_delete_menu_item(client):
  response = client.delete("/api/menu/1")
  assert response.status_code == 200