import os
import json
from dotenv import load_dotenv
from supabase import create_client, Client

load_dotenv()
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

print("Loading dataset.json...")
with open("dataset.json", "r", encoding="utf-8") as f:
    dataset = json.load(f)

print(f"Loaded {len(dataset)} students. Starting insertion...")

# Insert in smaller batches to avoid issues
batch_size = 5
for i in range(0, len(dataset), batch_size):
    batch = dataset[i:i+batch_size]
    print(f"Inserting batch {i//batch_size + 1}...")
    try:
        res = supabase.table("students").upsert(batch).execute()
        print(f"  Batch {i//batch_size + 1} successful.")
    except Exception as e:
        print(f"  Error in batch {i//batch_size + 1}: {e}")

print("Insertion complete.")
