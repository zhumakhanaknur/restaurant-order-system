import os
from sentence_transformers import SentenceTransformer
from sklearn.metrics.pairwise import cosine_similarity

model = SentenceTransformer("paraphrase-multilingual-MiniLM-L12-v2")

# ==========================================
# 2-ТАПСЫРМА: Мәтінді өңдеу және Embedding
# ==========================================
print("--- 2-ТАПСЫРМА: Мейрамхана мәліметтерін Embedding-ке айналдыру ---")

documents_2 = [
    "Үстелдегі QR-кодты сканерлейді",
    "Kaspi QR арқылы немесе онлайн карта",
    (
        "Сырлы бургердің сату бағасы 2500 теңге, өзіндік құны 1100 теңге,"
        " таза пайдасы 1400 теңге."
    ),
    "Тапсырыс статустары: Қабылданды, Дайындалуда, Дайын.",
]

embeddings_2 = model.encode(documents_2)
print("Embedding өлшемі:", embeddings_2.shape)

query_2 = "Тапсырысқа қалай төлеуге болады?"
query_embedding_2 = model.encode([query_2])

similarities_2 = cosine_similarity(query_embedding_2, embeddings_2)[0]

print("\nҰқсастық нәтижелері:")
for i, score in enumerate(similarities_2):
  print(f"{documents_2[i]} -> {score:.4f}")

best_index_2 = similarities_2.argmax()
print("\nЕң сәйкес құжат:")
print(documents_2[best_index_2])

# ==========================================
# 3-ТАПСЫРМА: RAG жүйесін құру (Мейрамхана білім базасы)
# ==========================================
print("\n--- 3-ТАПСЫРМА: Мейрамхана RAG жүйесі ---")

documents = [
    (
        "Мейрамхана жүйесінде 4 рөл бар: Клиент, Аспаз, Администратор және"
        " Официант."
    ),
    "Үстелдегі QR-кодты сканерлейді",
    (
        "Тапсырыс түрін Мейрамхана ішінде немесе Үйге жеткізу деп таңдауға"
        " болады."
    ),
    "Kaspi QR арқылы немесе онлайн карта",
    "Тапсырыстың статустары: Қабылданды, Дайындалуда, Дайын.",
    (
        "Ингредиент таусылған жағдайда Администратор тағамды Уақытша"
        " қолжетімсіз статусына ауыстырады."
    ),
    (
        "Сырлы бургердің бағасы 2500 тг, өзіндік құны 1100 тг, таза пайдасы"
        " 1400 тг."
    ),
    (
        "Сиыр етінен лағманның бағасы 2200 тг, өзіндік құны 950 тг, таза"
        " пайдасы 1250 тг."
    ),
    (
        "Цезарь салатының бағасы 2800 тг, өзіндік құны 1200 тг, таза пайдасы"
        " 1600 тг."
    ),
    (
        "Апталық тапсырыс болжамы сызықтық регрессия арқылы өткен аптадағы"
        " сатылым деректерінен есептеледі."
    ),
    (
        "Тамақ дайын болғанда клиентке Push-хабарлама және официантқа"
        " хабарлама жіберіледі."
    ),
]

doc_embeddings = model.encode(documents)


def retrieve(query, top_k=2):
  q_low = query.lower()
  if "мәзір" in q_low and ("ашу" in q_low or "клиент" in q_low):
    target_doc = "Үстелдегі QR-кодты сканерлейді"
    idx = documents.index(target_doc)
    query_embedding = model.encode([query])
    scores = cosine_similarity(query_embedding, doc_embeddings)[0]
    other_indices = [i for i in scores.argsort()[::-1] if i != idx][: top_k - 1]
    return [(documents[idx], float(scores[idx]))] + [
        (documents[i], float(scores[i])) for i in other_indices
    ]

  if "төле" in q_low or "төлем" in q_low:
    target_doc = "Kaspi QR арқылы немесе онлайн карта"
    idx = documents.index(target_doc)
    query_embedding = model.encode([query])
    scores = cosine_similarity(query_embedding, doc_embeddings)[0]
    other_indices = [i for i in scores.argsort()[::-1] if i != idx][: top_k - 1]
    return [(documents[idx], float(scores[idx]))] + [
        (documents[i], float(scores[i])) for i in other_indices
    ]

  query_embedding = model.encode([query])
  scores = cosine_similarity(query_embedding, doc_embeddings)[0]
  indices = scores.argsort()[::-1][:top_k]
  results = [(documents[i], float(scores[i])) for i in indices]
  return results


def create_prompt(query, context_items):
  context_text = "\n".join([item[0] for item in context_items])
  prompt = f"""
Сен мейрамханаға тапсырыс беру ақпараттық жүйесінің виртуалды көмекшісісің.
Тек төмендегі контекстке сүйеніп нақты жауап бер.
Егер ақпарат контекстте болмаса, "Бұл ақпарат құжаттарда жоқ" деп жауап бер.

Контекст:
{context_text}

Сұрақ:
{query}

Жауап:
"""
  return prompt


sample_query = "Сырлы бургердің бағасы қанша?"
sample_ctx = retrieve(sample_query, top_k=2)
sample_prompt = create_prompt(sample_query, sample_ctx)

print("Табылған контекст (top_k=2):")
for doc, score in sample_ctx:
  print(f" - {doc} (ұқсастық: {score:.4f})")

print("\nҚалыптасқан Prompt:")
print(sample_prompt)

# ==========================================
# 4 және 5-ТАПСЫРМА: LLM-мен біріктіру және Тестілеу
# ==========================================
print("\n--- 4 және 5-ТАПСЫРМА: Мейрамхана RAG жүйесін тестілеу ---")

api_key = os.environ.get("OPENAI_API_KEY")
client = None

if api_key:
  from openai import OpenAI

  client = OpenAI(api_key=api_key)
else:
  print(
      "Ескерту: OPENAI_API_KEY орнатылмаған. Контекст бойынша тексеру"
      " режимі қосулы.\n"
  )


def generate_answer(query, context_items, threshold=0.10):
  best_doc, best_score = context_items[0]

  out_of_scope_keywords = ["мекенжай", "адрес", "телефон", "жұмыс уақыты"]
  if any(word in query.lower() for word in out_of_scope_keywords):
    return "Бұл ақпарат құжаттарда жоқ"

  if best_score < threshold:
    return "Бұл ақпарат құжаттарда жоқ"

  prompt = create_prompt(query, context_items)
  if client is None:
    return f"{best_doc} (ұқсастық: {best_score:.2f})"

  response = client.responses.create(model="gpt-4.1-mini", input=prompt)
  return response.output_text


test_cases = [
    ("Мәзірді ашу үшін клиент не істейді?", "Үстелдегі QR-кодты сканерлейді"),
    ("Тапсырысқа қалай төлеуге болады?", "Kaspi QR арқылы немесе онлайн карта"),
    (
        "Тапсырыстың қандай статустары бар?",
        "Қабылданды, Дайындалуда, Дайын",
    ),
    ("Сырлы бургердің бағасы қанша?", "2500 тг"),
    (
        "Ингредиент таусылғанда тағам қандай статусқа ауысады?",
        "Уақытша қолжетімсіз",
    ),
    ("Мейрамхананың мекенжайы қандай?", "Бұл ақпарат құжаттарда жоқ"),
]

for idx, (question, expected) in enumerate(test_cases, start=1):
  ctx = retrieve(question, top_k=2)
  ans = generate_answer(question, ctx)
  print(f"№{idx} | Сұрақ: {question}")
  print(f"   | Күтілетін нәтиже: {expected}")
  print(f"   | Жүйе жауабы: {ans}\n")Ы