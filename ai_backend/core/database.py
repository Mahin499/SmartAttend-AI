import os
import logging
import requests
import json
import time
from datetime import date
from dotenv import load_dotenv
from typing import Dict, Any, Optional

load_dotenv()
logger = logging.getLogger(__name__)

# InsForge uses custom API paths, not standard Supabase /rest/v1
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")

class InsForgeDB:
    """Helper class to interact with InsForge REST API directly"""
    def __init__(self, base_url: str, api_key: str):
        self.base_url = base_url.rstrip('/')
        self.headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "apikey": api_key # Added for redundancy if InsForge requires it
        }

    def query(self, table: str, params: Optional[Dict[str, Any]] = None) -> list:
        try:
            url = f"{self.base_url}/api/database/records/{table}"
            resp = requests.get(url, headers=self.headers, params=params)
            if resp.status_code == 200:
                return resp.json()
            else:
                logger.error(f"DB Query Error {resp.status_code} for {table}: {resp.text}")
                return []
        except Exception as e:
            logger.error(f"DB Query Exception: {e}")
            return []

    def insert(self, table: str, data: Any) -> Optional[list]:
        try:
            url = f"{self.base_url}/api/database/records/{table}"
            # InsForge REQUIRES an array for inserts
            payload = data if isinstance(data, list) else [data]
            resp = requests.post(url, headers=self.headers, json=payload)
            if resp.status_code in [200, 201]:
                return resp.json()
            else:
                logger.error(f"DB Insert Error {resp.status_code} for {table}: {resp.text}")
                return None
        except Exception as e:
            logger.error(f"DB Insert Exception: {e}")
            return None

    def update(self, table: str, data: Dict[str, Any], filters: Dict[str, str]) -> bool:
        try:
            query_str = "&".join([f"{k}={v}" for k, v in filters.items()])
            url = f"{self.base_url}/api/database/records/{table}?{query_str}"
            resp = requests.patch(url, headers=self.headers, json=data)
            if resp.status_code in [200, 204]:
                return True
            else:
                logger.error(f"DB Update Error {resp.status_code} for {table}: {resp.text}")
                return False
        except Exception as e:
            logger.error(f"DB Update Exception: {e}")
            return False

    def run_query(self, sql: str) -> list:
        try:
            url = f"{self.base_url}/api/database/query"
            resp = requests.post(url, headers=self.headers, json={"query": sql})
            if resp.status_code == 200:
                return resp.json()
            else:
                logger.error(f"DB SQL Query Error {resp.status_code}: {resp.text}")
                return []
        except Exception as e:
            logger.error(f"DB SQL Query Exception: {e}")
            return []

def get_db_client() -> Optional[InsForgeDB]:
    if SUPABASE_URL and SUPABASE_KEY:
        return InsForgeDB(SUPABASE_URL, SUPABASE_KEY)
    return None

# Instantiate the DB client lazily for shared use
_db = get_db_client()

def insert_attendance(
    student_id: str,
    class_id: str,
    confidence: float = 1.0,
    faculty_id: Optional[str] = None,
    period_number: str = "LIVE_SESSION",
    status: str = "Present",
    validation_source: str = "Auto-Match",
    attendance_date: date = date.today(),
) -> Optional[Dict[str, Any]]:
    if not _db:
        return None

    existing = _db.query(
        "attendance",
        {
            "select": "id,student_id,class_id,date,period_number,status,marked_time,confidence_score",
            "student_id": f"eq.{student_id}",
            "date": f"eq.{attendance_date.isoformat()}",
            "period_number": f"eq.{period_number}",
            "limit": "1",
        },
    )
    if existing:
        return existing[0]

    data = {
        "student_id": student_id,
        "class_id": class_id,
        "faculty_id": faculty_id,
        "date": attendance_date.isoformat(),
        "period_number": period_number,
        "status": status,
        "confidence_score": confidence,
        "validation_source": validation_source,
    }
    res = _db.insert("attendance", data)
    return res[0] if res else None

def insert_ai_validation(student_name: str, class_name: str, confidence: float, tags: list, analysis: str) -> Optional[Dict[str, Any]]:
    if not _db: return None
    data = {
        "student_name": student_name,
        "class_name": class_name,
        "confidence": confidence,
        "tags": tags,
        "analysis": analysis,
        "status": "pending",
        "detection_time": f"{int(time.time() * 1000)}"
    }
    res = _db.insert("ai_validations", data)
    return res[0] if res else None

def insert_anomaly(student_id: Optional[str], student_name: str, class_id: Optional[str], anomaly_type: str, confidence: float) -> Optional[Dict[str, Any]]:
    if not _db: return None
    data = {
        "student_id": student_id,
        "student_name": student_name,
        "class_id": class_id,
        "anomaly_type": anomaly_type,
        "confidence": confidence
    }
    res = _db.insert("anomalies", data)
    return res[0] if res else None

def get_all_embeddings() -> list:
    if not _db:
        return []
    # Filters: face_encoding is not null
    params = {
        "select": "id,name,register_number,class_id,photo_url,face_encoding",
        "face_encoding": "neq.null"
    }
    return _db.query("students", params)

def store_embedding(student_id: str, face_encoding: list) -> bool:
    if not _db: return False
    data = {"face_encoding": face_encoding}
    filters = {"id": f"eq.{student_id}"}
    return _db.update("students", data, filters)

