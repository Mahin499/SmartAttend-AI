import cv2
import numpy as np
import logging
import os

logger = logging.getLogger(__name__)

MODEL_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
YOLO_MODEL_PATH = os.path.join(MODEL_DIR, "yolov8n.pt")
YOLO_FACE_MODEL_PATH = os.path.join(MODEL_DIR, "yolov8n-face.pt")

# ─── YOLOv8 for FACE + Phone detection ────────────────────────────────────────
YOLO_AVAILABLE = False
yolo_model = None
yolo_face_model = None

try:
    from ultralytics import YOLO
    # Main model for phone/object detection (class 67 = cell phone in COCO)
    yolo_model = YOLO(YOLO_MODEL_PATH)
    YOLO_AVAILABLE = True
    logger.info(f"YOLOv8 (object) loaded successfully from {YOLO_MODEL_PATH}.")
except Exception as e:
    logger.warning(f"Could not load YOLOv8 from {YOLO_MODEL_PATH}: {e}")

try:
    from ultralytics import YOLO as YOLOFace
    # YOLOv8 face-specific model — if not present falls back to standard model
    if os.path.exists(YOLO_FACE_MODEL_PATH):
        yolo_face_model = YOLOFace(YOLO_FACE_MODEL_PATH)
        logger.info(f"YOLOv8-face model loaded from {YOLO_FACE_MODEL_PATH}.")
    else:
        # Use standard yolov8n but detect class 0 (person) as face proxy
        yolo_face_model = yolo_model
        logger.info("yolov8n-face.pt not found — using yolov8n person detection as face proxy.")
except Exception as e:
    logger.warning(f"Could not load YOLO face model from {YOLO_FACE_MODEL_PATH}: {e}")


def get_yolo_face_boxes(frame: np.ndarray) -> list[tuple[int, int, int, int]]:
    """
    Use YOLO to detect face/person bounding boxes.
    Returns list of (x1, y1, x2, y2).
    """
    if not YOLO_AVAILABLE or yolo_face_model is None:
        return []

    try:
        face_model_path = YOLO_FACE_MODEL_PATH
        use_face_model = os.path.exists(face_model_path)
        if use_face_model:
            results = yolo_face_model(frame, verbose=False, classes=[0])
        else:
            results = yolo_face_model(frame, verbose=False, classes=[0])

        boxes = []
        for r in results:
            for box in r.boxes:
                conf = float(box.conf[0])
                if conf < 0.35:
                    continue
                x1, y1, x2, y2 = [int(v) for v in box.xyxy[0].cpu().numpy()]
                # If using person class, crop to head area (top 40% of box)
                if not use_face_model:
                    h = y2 - y1
                    y2 = y1 + int(h * 0.42)  # Head region only
                boxes.append((x1, y1, x2, y2))
        return boxes
    except Exception as e:
        logger.error(f"YOLO face detection error: {e}")
        return []


def get_yolo_detections(frame: np.ndarray) -> list[tuple[int, int, int, int]]:
    """
    Returns bounding boxes [x1, y1, x2, y2] for phones detected by YOLO.
    Class 67 = cell phone in COCO dataset.
    """
    if not YOLO_AVAILABLE or yolo_model is None:
        return []

    try:
        results = yolo_model(frame, verbose=False)
        phones = []
        for r in results:
            for box in r.boxes:
                cls_id = int(box.cls[0])
                if cls_id == 67:  # Cell phone
                    conf = float(box.conf[0])
                    if conf > 0.4:
                        x1, y1, x2, y2 = [int(v) for v in box.xyxy[0].cpu().numpy()]
                        phones.append((x1, y1, x2, y2))
        return phones
    except Exception as e:
        logger.error(f"YOLO phone detection error: {e}")
        return []


# ─── ESP32-CAM style overlay rendering ────────────────────────────────────────

def draw_face_overlay(frame: np.ndarray, x1: int, y1: int, x2: int, y2: int,
                       name: str, confidence: float) -> None:
    """
    Draws a styled bounding box + identification label EXACTLY like the
    ESP32-CAM reference image:
      ┌─ green box with corner brackets ─┐
      │ IDENTIFIED: JOHN                 │
      │ CONFIDENCE: 92%                  │
      └──────────────────────────────────┘
    """
    is_match = name != "Unknown"
    box_color = (0, 255, 80) if is_match else (0, 60, 255)      # bright green or red
    label_bg  = (0, 180, 60) if is_match else (0, 40, 200)
    conf_pct  = int(confidence * 100)

    # ── Main bounding box ──────────────────────────────────────────────────────
    cv2.rectangle(frame, (x1, y1), (x2, y2), box_color, 2)

    # Glowing effect (soft second rectangle slightly larger)
    overlay = frame.copy()
    cv2.rectangle(overlay, (x1 - 1, y1 - 1), (x2 + 1, y2 + 1), box_color, 1)
    cv2.addWeighted(overlay, 0.3, frame, 0.7, 0, frame)

    # ── Corner accent brackets (like ESP32-CAM) ────────────────────────────────
    cs = 18   # corner segment length
    t  = 3    # corner line thickness
    corners = [
        ((x1, y1), (x1 + cs, y1), (x1, y1 + cs)),   # top-left
        ((x2, y1), (x2 - cs, y1), (x2, y1 + cs)),   # top-right
        ((x1, y2), (x1 + cs, y2), (x1, y2 - cs)),   # bottom-left
        ((x2, y2), (x2 - cs, y2), (x2, y2 - cs)),   # bottom-right
    ]
    for (origin, h_end, v_end) in corners:
        cv2.line(frame, origin, h_end, box_color, t)
        cv2.line(frame, origin, v_end, box_color, t)

    # ── Label panel below the box ──────────────────────────────────────────────
    label1 = f"IDENTIFIED: {name.upper()}"
    label2 = f"CONFIDENCE: {conf_pct}%"

    font       = cv2.FONT_HERSHEY_SIMPLEX
    font_scale = 0.52
    thickness  = 1

    (w1, h1), _ = cv2.getTextSize(label1, font, font_scale, thickness + 1)
    (w2, h2), _ = cv2.getTextSize(label2, font, font_scale, thickness)

    panel_w = max(w1, w2) + 18
    panel_h = h1 + h2 + 20
    panel_x = x1
    panel_y = y2 + 4

    # If panel goes off-screen move it above box
    frame_h, frame_w = frame.shape[:2]
    if panel_y + panel_h > frame_h:
        panel_y = y1 - panel_h - 4

    # Dark background panel
    cv2.rectangle(frame,
                  (panel_x, panel_y),
                  (panel_x + panel_w, panel_y + panel_h),
                  (10, 10, 10), cv2.FILLED)
    # Coloured top border line
    cv2.rectangle(frame,
                  (panel_x, panel_y),
                  (panel_x + panel_w, panel_y + 2),
                  box_color, cv2.FILLED)

    # "IDENTIFIED" text — white
    cv2.putText(frame, label1,
                (panel_x + 8, panel_y + h1 + 6),
                font, font_scale, (255, 255, 255), thickness + 1, cv2.LINE_AA)

    # "CONFIDENCE" text — green/red based on match
    conf_color = (0, 255, 100) if is_match else (60, 100, 255)
    cv2.putText(frame, label2,
                (panel_x + 8, panel_y + h1 + h2 + 14),
                font, font_scale, conf_color, thickness, cv2.LINE_AA)


def draw_phone_overlay(frame: np.ndarray, x1: int, y1: int,
                        x2: int, y2: int) -> None:
    """Draw a red bounding box for phone detection."""
    cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 50, 255), 2)
    cv2.rectangle(frame, (x1, y1 - 24), (x1 + 120, y1), (0, 50, 255), cv2.FILLED)
    cv2.putText(frame, "PHONE DETECTED",
                (x1 + 4, y1 - 6),
                cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1, cv2.LINE_AA)


def draw_drowsy_overlay(frame: np.ndarray, name: str = "Unknown") -> None:
    """Full-width drowsiness alert banner at top."""
    h, w = frame.shape[:2]
    cv2.rectangle(frame, (0, 0), (w, 44), (0, 80, 200), cv2.FILLED)
    cv2.putText(frame, f"  ⚠  DROWSINESS DETECTED — {name.upper()}",
                (10, 30),
                cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2, cv2.LINE_AA)


# ─── MediaPipe Drowsiness Detection ───────────────────────────────────────────
MP_AVAILABLE = False
mp_face_mesh = None

try:
    import mediapipe as mp
    mp_face_mesh = mp.solutions.face_mesh.FaceMesh(
        max_num_faces=10,
        refine_landmarks=True,
        min_detection_confidence=0.5,
        min_tracking_confidence=0.5
    )
    MP_AVAILABLE = True
    logger.info("MediaPipe FaceMesh loaded successfully.")
except Exception as e:
    logger.warning(f"Could not load MediaPipe: {e}")


def euclidean_distance(pt1, pt2):
    return np.linalg.norm(np.array(pt1) - np.array(pt2))


def eye_aspect_ratio(eye):
    A = euclidean_distance(eye[1], eye[5])
    B = euclidean_distance(eye[2], eye[4])
    C = euclidean_distance(eye[0], eye[3])
    return (A + B) / (2.0 * C)


def check_drowsiness(frame: np.ndarray) -> list[bool]:
    """Returns list of bool flags — True if that face is drowsy."""
    if not MP_AVAILABLE or mp_face_mesh is None:
        return []

    try:
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        results = mp_face_mesh.process(rgb)
        h, w, _ = frame.shape
        flags = []

        if results.multi_face_landmarks:
            for lm in results.multi_face_landmarks:
                left_idx  = [33, 160, 158, 133, 153, 144]
                right_idx = [362, 385, 387, 263, 373, 380]
                left_eye  = [(int(lm.landmark[i].x * w), int(lm.landmark[i].y * h)) for i in left_idx]
                right_eye = [(int(lm.landmark[i].x * w), int(lm.landmark[i].y * h)) for i in right_idx]
                ear = (eye_aspect_ratio(left_eye) + eye_aspect_ratio(right_eye)) / 2.0
                flags.append(ear < 0.22)

        return flags
    except Exception as e:
        logger.error(f"MediaPipe detection error: {e}")
        return []
