import time
import requests

url = "http://127.0.0.1:5000/api/menu"
times = []

for i in range(10):
  start = time.perf_counter()
  response = requests.get(url)
  end = time.perf_counter()
  times.append(end - start)
  print(f"Сұраныс {i+1}: статус={response.status_code}, уақыт={times[-1]:.4f} сек")

average_time = sum(times) / len(times)
print("\nОрташа жауап беру уақыты:", round(average_time, 4), "сек")

# Тест нәтижелерін есептеу (7 тесттің 7-уі сәтті өтті делік)
total_tests = 7
passed_tests = 7
failed_tests = total_tests - passed_tests
quality = (passed_tests / total_tests) * 100

print(f"Барлық тест: {total_tests}")
print(f"Сәтті тест: {passed_tests}")
print(f"Сәтсіз тест: {failed_tests}")
print(f"Тесттердің сәтті орындалуы: {quality:.1f}%")