import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import streamlit as st

st.title("Бір тағамға 1 апталық тапсырыс және пайда болжамы")
st.write(
    "Апта күндері бойынша тағамға түсетін тапсырыс санын және сол"
    " тапсырыстардан түсетін пайданы болжау."
)

# Тағамдардың мысал базасы (бағасы және өзіндік құны теңгемен)
dishes_data = {
    "Сырлы бургер": {
        "price": 2500.0,
        "cost": 1100.0,
        # Дүйсенбі .. Жексенбі (7 күн) бойынша тапсырыс саны
        "weekly_orders": [3, 4, 1, 3, 5, 8, 7],
    },
    "Сиыр етінен лағман": {
        "price": 2200.0,
        "cost": 950.0,
        "weekly_orders": [2, 4, 2, 3, 4, 7, 8],
    },
    "Цезарь салаты": {
        "price": 2800.0,
        "cost": 1200.0,
        "weekly_orders": [2, 3, 1, 2, 4, 6, 7],
    },
}

days = [
    "Дүйсенбі",
    "Сейсенбі",
    "Сәрсенбі",
    "Бейсенбі",
    "Жұма",
    "Сенбі",
    "Жексенбі",
]

selected_dish = st.selectbox("Тағамды таңдаңыз", list(dishes_data.keys()))
dish = dishes_data[selected_dish]

col_p1, col_p2 = st.columns(2)
price = col_p1.number_input(
    "Тағам бағасы (тг)", min_value=100.0, value=dish["price"], step=100.0
)
cost = col_p2.number_input(
    "Өзіндік құны (тг)",
    min_value=0.0,
    max_value=price,
    value=dish["cost"],
    step=100.0,
)

profit_per_dish = price - cost
st.info(f"Бір порциядан түсетін таза пайда: **{profit_per_dish:,.0f} тг**")

# Өткен аптадағы нақты саны (өзгертуге болады)
st.subheader("Өткен аптадағы тапсырыс саны (күндер бойынша)")
actual_orders = []
cols = st.columns(7)
for i, day in enumerate(days):
  val = cols[i].number_input(
      day[:3],
      min_value=0,
      max_value=100,
      value=int(dish["weekly_orders"][i]),
      key=f"{selected_dish}_{day}",
  )
  actual_orders.append(val)

actual_arr = np.array(actual_orders, dtype=float)

# Сызықтық регрессия: X = 1..7 (апта күндері), y = өткен аптадағы тапсырыс саны
x_idx = np.arange(1, 8, dtype=float)
w, b = np.polyfit(x_idx, actual_arr, 1)
trend_component = w * x_idx + b

# Келесі аптаға болжам (өткен аптадағы күндік динамика мен сызықтық тренд үйлесімі)
forecast_orders = np.round(0.6 * actual_arr + 0.4 * trend_component).clip(min=0)

forecast_revenue = forecast_orders * price
forecast_profit = forecast_orders * profit_per_dish

df_result = pd.DataFrame({
    "Апта күні": days,
    "Өткен апта (дана)": actual_orders,
    "Болжам тапсырыс (дана)": forecast_orders.astype(int),
    "Болжам түсім (тг)": forecast_revenue.astype(int),
    "Болжам пайда (тг)": forecast_profit.astype(int),
})

st.subheader("1 аптаға болжам кестесі")
st.dataframe(df_result, use_container_width=True)

# Сызықтық регрессия сапа метрикалары (нақты өткен апта vs сызықтық тренд)
mae_orders = float(np.mean(np.abs(actual_arr - trend_component)))
rmse_orders = float(np.sqrt(np.mean((actual_arr - trend_component) ** 2)))

ss_res = float(np.sum((actual_arr - trend_component) ** 2))
ss_tot = float(np.sum((actual_arr - np.mean(actual_arr)) ** 2))
r2_orders = float(1.0 - (ss_res / ss_tot)) if ss_tot != 0 else 0.0

st.write(f"**Сызықтық регрессия теңдеуі:** $y = {w:.2f} \\cdot x + {b:.2f}$")

st.subheader("Модель сапасын бағалау метрикалары")
m_col1, m_col2, m_col3 = st.columns(3)
m_col1.metric("R² (Детерминация)", f"{r2_orders:.3f}")
m_col2.metric("MAE (Орташа қате)", f"{mae_orders:.2f} дана")
m_col3.metric("RMSE (Квадраттық қате)", f"{rmse_orders:.2f} дана")

total_orders_week = int(forecast_orders.sum())
total_revenue_week = float(forecast_revenue.sum())
total_profit_week = float(forecast_profit.sum())

st.subheader("1 апталық жиынтық көрсеткіштер")
s_col1, s_col2, s_col3 = st.columns(3)
s_col1.metric("Болжам тапсырыс", f"{total_orders_week} дана")
s_col2.metric("Болжам түсім", f"{total_revenue_week:,.0f} тг")
s_col3.metric("Болжам таза пайда", f"{total_profit_week:,.0f} тг")

# Бір график: Өткен апта, Болжам (келесі апта) және Сызықтық регрессия
fig, ax = plt.subplots(figsize=(8, 4.5))
ax.plot(
    days, actual_arr, marker="o", linewidth=2, label="Өткен апта (нүктелер)"
)
ax.plot(
    days,
    forecast_orders,
    marker="o",
    linewidth=2,
    label="Болжам (келесі апта)",
)
ax.plot(
    days,
    trend_component,
    linestyle="--",
    color="red",
    linewidth=2,
    label="Сызықтық регрессия",
)
ax.set_title(f"{selected_dish}: Тапсырыс саны және сызықтық регрессия")
ax.set_xlabel("Апта күндері")
ax.set_ylabel("Тапсырыс саны (дана)")
ax.tick_params(axis="x", rotation=25)
ax.legend()
plt.tight_layout()
st.pyplot(fig)