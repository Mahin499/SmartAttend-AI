import json

with open("c:/Users/mahin/Desktop/Future Projects/ai_backend/dataset.json", "r", encoding="utf-8") as f:
    dataset = json.load(f)

sql = "INSERT INTO public.students (id, name, register_number, class_id, photo_url, face_encoding) VALUES "
vals = []
for d in dataset:
    encoding_str = json.dumps(d['face_encoding'])
    name = d['name'].replace("'", "''")
    vals.append(f"('{d['id']}', '{name}', '{d['register_number']}', '{d['class_id']}', '{d['photo_url']}', '{encoding_str}'::jsonb)")

sql_statements = []
for val in vals:
    stmt = f"INSERT INTO public.students (id, name, register_number, class_id, photo_url, face_encoding) VALUES {val};"
    sql_statements.append(stmt)

sql = "\n".join(sql_statements)

with open("c:/Users/mahin/Desktop/Future Projects/ai_backend/final_students.sql", "w", encoding="utf-8") as f:
    f.write(sql)

print(f"Generated {len(sql_statements)} SQL statements.")
