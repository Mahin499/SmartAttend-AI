import os
import cv2
import asyncio
import json
import uuid
from fastapi import FastAPI, Response, Query
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
import uvicorn
import logging
import numpy as np
import time
from datetime import datetime
from core.config import config

try:
    import pandas as pd
except ImportError:
    pd = None
    logging.getLogger(__name__).warning("Pandas not installed - attendance Excel logging will use CSV fallback.")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="SmartAttend AI Backend")
start_time = time.time()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Global State ──────────────────────────────────────────────────────────────
camera_active = False
cap = None
current_detections: dict = {"class_id": None, "faces": []}
reference_faces: dict = {}
marked_uploaded: set = set()

# Cache for student embeddings
embedding_cache = {"data": [], "last_sync": 0}
CACHE_TTL = 300  # refreshed explicitly after enrollment/re-encoding

cfg_rec = config.get("recognition", {})
MATCH_THRESHOLD = cfg_rec.get("match_threshold", 0.55)
HIGH_CONF_THRESHOLD = cfg_rec.get("high_confidence_threshold", 0.70)
UNKNOWN_LABEL = cfg_rec.get("unknown_label", "Unknown")

cfg_live = config.get("live_session", {})
LIVE_FPS = cfg_live.get("fps", 15)

cfg_db = config.get("database", {})
DB_PATH = cfg_db.get("path", "./face_database/")

cfg_attn = config.get("attendance", {})
EXCEL_PATH = cfg_attn.get("excel", {}).get("path", "attendance_uploads.xlsx")
CSV_PATH = EXCEL_PATH.replace(".xlsx", ".csv")

DEFAULT_PERIOD = "LIVE_SESSION"
INVALID_CLASS_IDS = {"", "DEFAULT", "DEFAULT_CLASS_ID", "LIVE_SESSION"}


def normalize_embedding(emb: np.ndarray) -> np.ndarray:
    emb_arr = np.array(emb, dtype=np.float32)
    norm = np.linalg.norm(emb_arr)
    return emb_arr / norm if norm > 0 else emb_arr


def cosine_similarity(a: np.ndarray, b: np.ndarray) -> float:
    a_norm = normalize_embedding(a)
    b_norm = normalize_embedding(b)
    return float(np.dot(a_norm, b_norm))


def is_valid_class_id(class_id: str | None) -> bool:
    if not class_id or class_id in INVALID_CLASS_IDS:
        return False
    try:
        uuid.UUID(str(class_id))
        return True
    except ValueError:
        return False


def parse_embedding(value) -> np.ndarray | None:
    if value is None:
        return None

    parsed = value
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
        except json.JSONDecodeError:
            logger.warning("Skipping malformed face encoding string from database.")
            return None

    if not isinstance(parsed, (list, tuple, np.ndarray)):
        return None

    emb = np.asarray(parsed, dtype=np.float32)
    if emb.ndim != 1 or emb.size == 0 or np.isnan(emb).any():
        return None

    return normalize_embedding(emb)


def load_known_embeddings() -> list[dict]:
    known_students: list[dict] = []
    for student in get_all_embeddings():
        emb = parse_embedding(student.get("face_encoding"))
        if emb is None:
            continue
        known_students.append(
            {
                "id": student.get("id"),
                "name": student.get("name") or UNKNOWN_LABEL,
                "register_number": student.get("register_number"),
                "class_id": student.get("class_id"),
                "photo_url": student.get("photo_url"),
                "face_encoding": emb,
            }
        )
    return known_students


def get_cached_embeddings():
    global embedding_cache
    now = time.time()
    if now - embedding_cache["last_sync"] > CACHE_TTL or not embedding_cache["data"]:
        logger.info("Syncing student embeddings from database...")
        embedding_cache["data"] = load_known_embeddings()
        embedding_cache["last_sync"] = now
    return embedding_cache["data"]


def clear_embedding_cache():
    embedding_cache["data"] = []
    embedding_cache["last_sync"] = 0


def match_embedding(embedding: np.ndarray, db_students: list[dict]) -> dict:
    best = {
        "student_id": None,
        "name": UNKNOWN_LABEL,
        "register_number": None,
        "confidence": 0.0,
    }

    for student in db_students:
        db_emb = student.get("face_encoding")
        if db_emb is None or db_emb.shape != embedding.shape:
            continue

        similarity = cosine_similarity(embedding, db_emb)
        if similarity > best["confidence"]:
            best = {
                "student_id": student["id"],
                "name": student["name"],
                "register_number": student.get("register_number"),
                "confidence": similarity,
            }

    for ref_name, ref_emb in reference_faces.items():
        if ref_emb.shape != embedding.shape:
            continue

        similarity = cosine_similarity(embedding, ref_emb)
        if similarity > best["confidence"]:
            best = {
                "student_id": "UPLOADED_REF",
                "name": ref_name,
                "register_number": None,
                "confidence": similarity,
            }

    if best["confidence"] < MATCH_THRESHOLD:
        best["student_id"] = None
        best["name"] = UNKNOWN_LABEL
        best["register_number"] = None

    return best


def detect_and_match_faces(frame: np.ndarray, db_students: list[dict]) -> list[dict]:
    try:
        from core.vision import app as insight_app, INSIGHTFACE_AVAILABLE
    except Exception:
        insight_app = None
        INSIGHTFACE_AVAILABLE = False

    matches: list[dict] = []
    if INSIGHTFACE_AVAILABLE and insight_app is not None:
        detected_faces = insight_app.get(frame)
        for face in sorted(
            detected_faces,
            key=lambda item: (item.bbox[2] - item.bbox[0]) * (item.bbox[3] - item.bbox[1]),
            reverse=True,
        ):
            embedding = getattr(face, "normed_embedding", None)
            bbox = getattr(face, "bbox", None)
            if embedding is None or bbox is None:
                continue

            emb = normalize_embedding(embedding)
            match = match_embedding(emb, db_students)
            x1, y1, x2, y2 = bbox.astype(int)
            matches.append(
                {
                    "x1": int(x1),
                    "y1": int(y1),
                    "x2": int(x2),
                    "y2": int(y2),
                    "student_id": match["student_id"],
                    "name": match["name"],
                    "register_number": match["register_number"],
                    "confidence": round(float(match["confidence"]), 3),
                }
            )
        return matches

    boxes = get_yolo_face_boxes(frame)
    if not boxes:
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        face_cascade = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        )
        detected = face_cascade.detectMultiScale(gray, 1.1, 5, minSize=(60, 60))
        boxes = [(int(x), int(y), int(x + w), int(y + h)) for (x, y, w, h) in detected]

    for (x1, y1, x2, y2) in boxes:
        width = x2 - x1
        height = y2 - y1
        if width <= 0 or height <= 0:
            continue
        matches.append(
            {
                "x1": int(x1),
                "y1": int(y1),
                "x2": int(x2),
                "y2": int(y2),
                "student_id": None,
                "name": UNKNOWN_LABEL,
                "register_number": None,
                "confidence": 0.0,
            }
        )

    return matches


def record_match(face_result: dict, class_id: str, marked_attendance: set[str], tag: str):
    matched_id = face_result.get("student_id")
    matched_name = face_result.get("name") or UNKNOWN_LABEL
    confidence = float(face_result.get("confidence") or 0.0)

    if matched_id == "UPLOADED_REF":
        if matched_name not in marked_uploaded:
            log_attendance_excel(matched_name, confidence)
            marked_uploaded.add(matched_name)
            logger.info(f"✓ Marked (Excel): {matched_name} ({confidence*100:.1f}%)")
        return

    if not matched_id or matched_id in marked_attendance:
        return

    if confidence < HIGH_CONF_THRESHOLD:
        return

    if not is_valid_class_id(class_id):
        logger.warning(
            "Skipping attendance write for %s because class_id '%s' is not a valid UUID.",
            matched_name,
            class_id,
        )
        return

    attendance = insert_attendance(
        matched_id,
        class_id,
        confidence,
        period_number=DEFAULT_PERIOD,
    )
    if not attendance:
        return

    insert_ai_validation(
        student_name=matched_name,
        class_name="Live Session",
        confidence=confidence * 100,
        tags=[tag, "ArcFace", "Cosine-Similarity"],
        analysis=(
            f"ArcFace matched {matched_name} with cosine similarity "
            f"{confidence:.3f} using the live session pipeline."
        ),
    )
    marked_attendance.add(matched_id)
    logger.info(f"✓ Marked: {matched_name} ({confidence*100:.1f}%)")

def log_attendance_excel(name: str, confidence: float):
    if pd is None:
        csv_filename = CSV_PATH
        row = f"{name},{datetime.now().strftime('%Y-%m-%d %H:%M:%S')},{confidence*100:.1f}%\n"
        if not os.path.exists(csv_filename):
            with open(csv_filename, "w", encoding="utf-8") as f:
                f.write("Name,Time,Confidence\n")
                f.write(row)
        else:
            with open(csv_filename, "a", encoding="utf-8") as f:
                f.write(row)
        return

    filename = EXCEL_PATH
    record = {
        "Name": [name],
        "Time": [datetime.now().strftime("%Y-%m-%d %H:%M:%S")],
        "Confidence": [f"{confidence*100:.1f}%"]
    }
    df_new = pd.DataFrame(record)
    
    if os.path.exists(filename):
        try:
            df_existing = pd.read_excel(filename)
            df_combined = pd.concat([df_existing, df_new], ignore_index=True)
            df_combined.to_excel(filename, index=False)
        except Exception as e:
            logger.error(f"Error appending to excel: {e}")
            df_new.to_excel(filename, index=False)
    else:
        df_new.to_excel(filename, index=False)

# ── Camera helpers ────────────────────────────────────────────────────────────
def get_camera():
    global cap
    if cap is None or not cap.isOpened():
        cap = cv2.VideoCapture(0)
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
    return cap

def release_camera():
    global cap
    if cap is not None:
        cap.release()
        cap = None

# ── Import helpers ────────────────────────────────────────────────────────────
from core.database import insert_ai_validation, get_all_embeddings, insert_attendance, insert_anomaly
from core.detection import (
    get_yolo_face_boxes,
    get_yolo_detections,
    check_drowsiness,
    draw_face_overlay,
    draw_phone_overlay,
    draw_drowsy_overlay,
    YOLO_AVAILABLE,
)

last_anomaly_time = 0


# ── Frame generation ──────────────────────────────────────────────────────────
async def generate_frames(class_id: str = "DEFAULT_CLASS_ID"):
    global camera_active, last_anomaly_time, current_detections

    camera = get_camera()
    current_detections = {"class_id": class_id, "faces": [], "marked": []}

    # Pre-fetch student embeddings from DB once per session
    db_students = get_cached_embeddings()
    logger.info(f"Session started — {len(db_students)} students loaded for matching.")

    # Track who has already been marked this session to avoid duplicates
    marked_attendance: set = set()

    # ── Try loading InsightFace ───────────────────────────────────────────────
    try:
        from core.vision import app as insight_app, INSIGHTFACE_AVAILABLE
    except Exception:
        insight_app = None
        INSIGHTFACE_AVAILABLE = False

    while camera_active:
        success, frame = camera.read()
        if not success:
            await asyncio.sleep(0.05)
            continue

        display_frame = frame.copy()
        frame_faces: list = []

        try:
            if INSIGHTFACE_AVAILABLE and insight_app is not None:
                frame_faces = detect_and_match_faces(frame, db_students)
            else:
                frame_faces = detect_and_match_faces(frame, [])

            for face_result in frame_faces:
                draw_face_overlay(
                    display_frame,
                    face_result["x1"],
                    face_result["y1"],
                    face_result["x2"],
                    face_result["y2"],
                    face_result["name"],
                    float(face_result["confidence"]),
                )
                record_match(face_result, class_id, marked_attendance, "Live-Session")

        except Exception as e:
            logger.error(f"Face detection pipeline error: {e}")

        # Update shared detection state for /detection_state endpoint
        current_detections["faces"] = frame_faces
        current_detections["marked"] = list(marked_attendance)

        # ── STEP 3: Phone detection (YOLO) ────────────────────────────────────
        try:
            phones = get_yolo_detections(frame)
            now = time.time()
            for (px1, py1, px2, py2) in phones:
                draw_phone_overlay(display_frame, px1, py1, px2, py2)
                if now - last_anomaly_time > 15:
                    insert_anomaly(None, "Unknown", class_id, "Phone Usage", 85.5)
                    insert_ai_validation(
                        student_name="Unknown",
                        class_name="Live Session",
                        confidence=85.5,
                        tags=["Anomaly Detected", "Phone Usage"],
                        analysis="YOLO detected phone usage during live session."
                    )
                    last_anomaly_time = now
        except Exception as e:
            logger.error(f"Phone detection error: {e}")

        # ── STEP 4: Drowsiness detection ──────────────────────────────────────
        try:
            drowsy_flags = check_drowsiness(frame)
            now = time.time()
            if drowsy_flags and any(drowsy_flags):
                draw_drowsy_overlay(display_frame)
                if now - last_anomaly_time > 15:
                    insert_anomaly(None, "Unknown", class_id, "Sleeping", 90.0)
                    insert_ai_validation(
                        student_name="Unknown",
                        class_name="Live Session",
                        confidence=90.0,
                        tags=["Drowsy Detected", "Anomaly Detected"],
                        analysis="MediaPipe EAR detected drowsiness/sleeping."
                    )
                    last_anomaly_time = now
        except Exception as e:
            logger.error(f"Drowsiness detection error: {e}")

        # ── Status watermark ──────────────────────────────────────────────────
        face_count = len(frame_faces)
        status_text = (f"SmartAttend AI  |  {face_count} face(s)"
                       if face_count > 0 else "SmartAttend AI  |  Scanning...")
        cv2.putText(display_frame, status_text,
                    (12, display_frame.shape[0] - 12),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 255, 100), 1, cv2.LINE_AA)

        # ── Encode and yield MJPEG frame ──────────────────────────────────────
        ret, buffer = cv2.imencode(
            '.jpg', display_frame,
            [cv2.IMWRITE_JPEG_QUALITY, 88]
        )
        if not ret:
            continue

        yield (b'--frame\r\n'
               b'Content-Type: image/jpeg\r\n\r\n' + buffer.tobytes() + b'\r\n')

        await asyncio.sleep(1.0 / max(1, LIVE_FPS))


# ── Routes ─────────────────────────────────────────────────────────────────────

@app.get("/")
def read_root():
    return {
        "status": "ok",
        "message": "SmartAttend AI Backend running.",
        "yolo": YOLO_AVAILABLE
    }


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": "SmartAttend AI Backend",
        "yolo": YOLO_AVAILABLE,
        "insightface": "core.vision" in globals() or "insightface" in str(locals()),
        "uptime": time.time() - start_time
    }

@app.get("/ping")
def ping():
    return {"status": "pong", "timestamp": datetime.now().isoformat()}


@app.get("/detection_state")
def detection_state(class_id: str = Query(None)):
    """Return the latest face detection results for the canvas overlay."""
    return {
        "class_id": current_detections.get("class_id"),
        "faces": current_detections.get("faces", []),
    }


@app.get("/video_feed")
async def video_feed(class_id: str = Query("DEFAULT_CLASS_ID")):
    """MJPEG stream with real-time annotated camera frames."""
    global camera_active
    camera_active = True
    return StreamingResponse(
        generate_frames(class_id),
        media_type="multipart/x-mixed-replace; boundary=frame"
    )


@app.post("/stop_camera")
def stop_camera():
    global camera_active
    camera_active = False
    release_camera()
    current_detections["faces"] = []
    current_detections["marked"] = []
    return {"status": "ok", "message": "Camera stopped."}


@app.post("/start_session")
def start_session(class_id: str = Query("DEFAULT_CLASS_ID")):
    """Called by browser to signal a new session is starting."""
    global current_detections
    current_detections = {"class_id": class_id, "faces": [], "marked": []}
    logger.info(f"Browser session started: {class_id}")
    return {"status": "ok", "class_id": class_id}


@app.post("/api/refresh_embeddings")
def refresh_embeddings():
    clear_embedding_cache()
    count = len(get_cached_embeddings())
    return {"status": "ok", "students_loaded": count}


@app.post("/process_frame")
async def process_frame(frame: bytes = None, class_id: str = Query("DEFAULT")):
    """
    Receives a JPEG frame from the browser webcam, runs the full
    face-recognition + anomaly pipeline, and updates current_detections.
    The browser polls /detection_state to get the results back.
    """
    from fastapi import UploadFile, File, Form
    return {"status": "ok", "message": "Use multipart form upload"}


from fastapi import UploadFile, File, Form as FastForm

@app.post("/api/upload_reference_photo")
async def upload_reference_photo(name: str = FastForm(...), image: UploadFile = File(...)):
    try:
        from core.vision import get_face_encoding
        content = await image.read()
        import base64
        b64_string = base64.b64encode(content).decode('utf-8')
        encoding = get_face_encoding(b64_string)
        
        from numpy.linalg import norm
        emb_arr = np.array(encoding, dtype=np.float32)
        n = norm(emb_arr)
        if n > 0:
            emb_arr = emb_arr / n
            
        reference_faces[name] = emb_arr
        return {"status": "ok", "message": f"Reference photo for {name} uploaded."}
    except Exception as e:
        logger.error(f"Upload reference error: {e}")
        return {"status": "error", "message": str(e)}

@app.post("/process_frame_upload")
async def process_frame_upload(
    frame: UploadFile = File(...),
    class_id: str = FastForm(default="DEFAULT")
):
    """
    Receives JPEG frame from the browser, runs AI pipeline,
    updates /detection_state with latest face detections.
    """
    global current_detections, last_anomaly_time

    try:
        contents = await frame.read()
        nparr = np.frombuffer(contents, np.uint8)
        img   = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        if img is None:
            return {"status": "error", "message": "Could not decode frame"}

        db_students = get_cached_embeddings()
        marked_ids = set(current_detections.get("marked", []))
        frame_faces = detect_and_match_faces(img, db_students)

        for face_result in frame_faces:
            record_match(face_result, class_id, marked_ids, "Browser-Frame")

        current_detections["faces"] = frame_faces
        current_detections["marked"] = list(marked_ids)

        # Phone detection
        try:
            from core.detection import get_yolo_detections
            phones = get_yolo_detections(img)
            now = time.time()
            for (px1, py1, px2, py2) in phones:
                if now - last_anomaly_time > 15:
                    insert_anomaly(None, "Unknown", class_id, "Phone Usage", 85.5)
                    insert_ai_validation(
                        student_name="Unknown",
                        class_name="Live Session",
                        confidence=85.5,
                        tags=["Anomaly Detected", "Phone Usage", "Distracted", "Mobile"],
                        analysis="YOLO detected phone usage during live session browser upload."
                    )
                    last_anomaly_time = now
        except Exception as e:
            logger.error(f"Phone detection error: {e}")

        # Drowsiness
        drowsy = check_drowsiness(img)
        now = time.time()
        if drowsy and any(drowsy) and now - last_anomaly_time > 15:
            insert_anomaly(None, "Unknown", class_id, "Sleeping", 90.0)
            last_anomaly_time = now

        return {"status": "ok", "faces": len(frame_faces), "results": frame_faces}

    except Exception as e:
        logger.error(f"process_frame_upload error: {e}")
        return {"status": "error", "message": str(e)}


@app.post("/api/recognize")
async def recognize_frame(
    frame: UploadFile = File(...),
    class_id: str = FastForm(default="DEFAULT")
):
    return await process_frame_upload(frame, class_id)

@app.post("/recognize-face")
async def recognize_face_v2(
    frame: UploadFile = File(...),
    class_id: str = FastForm(default="DEFAULT")
):
    """Alias for /api/recognize as requested by some frontend versions."""
    return await process_frame_upload(frame, class_id)


# ── Enroll endpoint ────────────────────────────────────────────────────────────
from pydantic import BaseModel

class EnrollRequest(BaseModel):
    student_id: str
    image_base64: str

@app.post("/api/enroll")
async def enroll_student(req: EnrollRequest):
    try:
        from core.vision import get_face_encoding
        encoding = get_face_encoding(req.image_base64)
        
        # Normalize and return the enrollment embedding for frontend storage.
        emb_arr = np.array(encoding, dtype=np.float32)
        emb_arr = normalize_embedding(emb_arr)
        
        # Check for duplicates using cosine similarity natively
        db_students = get_cached_embeddings()
        for student in db_students:
            try:
                db_emb = student.get("face_encoding")
                if db_emb is None or db_emb.shape != emb_arr.shape:
                    continue
                sim = cosine_similarity(emb_arr, db_emb)
                if sim >= 0.85:
                    return {"success": False, "error": f"Person already registered as {student['name']}"}
            except Exception as loop_e:
                logger.warning(f"Skipping student {student.get('name')} in duplicate check due to error: {loop_e}")

        return {"success": True, "encoding": emb_arr.tolist()}
    except Exception as e:
        logger.error(f"/api/enroll error: {e}")
        return {"success": False, "error": str(e)}

@app.post("/api/detect")
async def detect_face(req: EnrollRequest):
    """Verifies if a face is present in the image before enrollment."""
    try:
        import base64
        content = base64.b64decode(req.image_base64.split(",")[-1])
        nparr = np.frombuffer(content, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        if img is None:
            return {"success": False, "error": "Invalid image data"}

        try:
            from core.vision import app as insight_app, INSIGHTFACE_AVAILABLE
        except Exception:
            insight_app = None
            INSIGHTFACE_AVAILABLE = False

        face_count = 0
        if INSIGHTFACE_AVAILABLE and insight_app is not None:
            face_count = len(insight_app.get(img))
        else:
            boxes = get_yolo_face_boxes(img)
            if not boxes:
                gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
                fc = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
                boxes = fc.detectMultiScale(gray, 1.1, 5, minSize=(60, 60))
            face_count = len(boxes)

        if face_count == 0:
            return {"success": False, "error": "No face detected. Please ensure your face is clearly visible."}
        if face_count > 1:
            return {"success": False, "error": "Multiple faces detected. Please ensure only one person is in the frame."}

        return {"success": True, "message": "Face detected successfully"}
    except Exception as e:
        logger.error(f"Detect error: {e}")
        return {"success": False, "error": str(e)}

@app.get("/api/reports/attendance")
async def get_attendance_report(
    class_id: str = "all",
    report_date: str | None = Query(None, alias="date"),
    month: str | None = None,
):
    """Generate attendance report data. Frontend will convert to Excel."""
    from core.database import get_db_client

    db_client = get_db_client()
    if not db_client:
        return {"success": False, "error": "Database configuration is not available."}

    params = {
        "select": (
            "student_id,class_id,date,marked_time,status,confidence_score,"
            "students(name,register_number),classes(class_name,department,semester)"
        ),
        "order": "marked_time.desc",
    }
    if class_id != "all":
        params["class_id"] = f"eq.{class_id}"
    if report_date:
        params["date"] = f"eq.{report_date}"

    records = db_client.query("attendance", params)
    formatted = []
    for row in records:
        student = row.get("students") or {}
        class_row = row.get("classes") or {}
        confidence = row.get("confidence_score")
        confidence_pct = (
            round(float(confidence) * 100, 2)
            if isinstance(confidence, (int, float))
            else None
        )
        formatted.append(
            {
                "student_id": row.get("student_id"),
                "class_id": row.get("class_id"),
                "name": student.get("name", UNKNOWN_LABEL),
                "register_number": student.get("register_number", UNKNOWN_LABEL),
                "class_name": class_row.get("class_name", UNKNOWN_LABEL),
                "department": class_row.get("department", UNKNOWN_LABEL),
                "semester": class_row.get("semester"),
                "date": row.get("date"),
                "marked_time": row.get("marked_time"),
                "status": row.get("status"),
                "confidence": confidence_pct,
            }
        )

    return {"success": True, "data": formatted}



if __name__ == "__main__":
    port = int(os.getenv("PORT", "8000"))
    reload = os.getenv("DEV", "0") == "1"
    logger.info(f"Starting SmartAttend AI Backend on port {port}...")
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=reload)
