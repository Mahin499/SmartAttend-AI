import requests
import base64
import uuid
import time
import json

classes = [
    {"id": "39f1cc80-3193-440e-ba51-f75484af4236", "name": "CS Batch A"},
    {"id": "4ef09a5a-fe3c-49c6-90c6-6d1189f37c7b", "name": "CS Batch B"},
    {"id": "1d61af80-d742-4c2d-a36d-8facea4beabd", "name": "CS Batch C"}
]

print("Fetching 15 users from randomuser.me...")
ru_resp = requests.get("https://randomuser.me/api/?results=15&inc=name,picture")
users_data = ru_resp.json()["results"]

sql_statements = []

count = 0
for idx, user in enumerate(users_data):
    full_name = f"{user['name']['first']} {user['name']['last']}".replace("'", "''")
    pic_url = user['picture']['large']
    
    img_resp = requests.get(pic_url)
    img_b64 = "data:image/jpeg;base64," + base64.b64encode(img_resp.content).decode("utf-8")
    
    student_id = str(uuid.uuid4())
    print(f"[{idx+1}/15] Enrolling user...")
    
    api_res = requests.post("http://localhost:8000/api/enroll", json={
        "student_id": student_id,
        "image_base64": img_b64
    })
    
    if api_res.status_code == 200:
        data = api_res.json()
        if data.get("success") and data.get("encoding"):
            encoding = data["encoding"]
            assigned_class = classes[count % len(classes)]
            
            student_record = {
                "id": student_id,
                "name": full_name,
                "register_number": f"REG2025{count:03d}",
                "class_id": assigned_class['id'],
                "photo_url": pic_url,
                "face_encoding": encoding
            }
            sql_statements.append(student_record)
            
            count += 1
            print(f"  -> Added {full_name.encode('ascii','ignore').decode('utf-8')}")
        else:
            print("  -> Face not detected.")
    else:
        print(f"  -> API Error: {api_res.status_code}")
    
    time.sleep(1)

with open("dataset.json", "w", encoding="utf-8") as f:
    json.dump(sql_statements, f)

print(f"Successfully created dataset.json with {count} records.")
