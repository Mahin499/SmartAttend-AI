import os
import cv2
import base64
import numpy as np
from fastapi import FastAPI, HTTPException, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
import time

app = FastAPI(title="SmartAttend AI - Lightweight Backend")

# Enable CORS for frontend connectivity
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Load Haarcascade for face detection
# OpenCV includes these in cv2.data.haarcascades
FACE_CASCADE = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')

def decode_image(base64_string: str):
    try:
        if "," in base64_string:
            base64_string = base64_string.split(",")[1]
        img_data = base64.b64decode(base64_string)
        nparr = np.frombuffer(img_data, np.uint8)
        return cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid image format: {str(e)}")

class RecognizeRequest(BaseModel):
    image_base64: str
    class_id: Optional[str] = "DEFAULT"

@app.get("/")
def read_root():
    return {"status": "ok", "message": "SmartAttend AI Lightweight Backend is active."}

@app.get("/health")
def health_check():
    return {"status": "healthy", "engine": "OpenCV-Haarcascade", "uptime": time.time()}

@app.post("/recognize")
async def detect_faces_only(image_base64: str = Form(...), class_id: str = Form("DEFAULT")):
    """
    Primary endpoint for face detection using OpenCV.
    Returns bounding boxes for detected faces.
    """
    img = decode_image(image_base64)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    
    # Detect faces
    faces = FACE_CASCADE.detectMultiScale(gray, 1.1, 4, minSize=(30, 30))
    
    results = []
    for (x, y, w, h) in faces:
        results.append({
            "bbox": [int(y), int(x + w), int(y + h), int(x)], # [top, right, bottom, left] for frontend compatibility
            "name": "Face Detected",
            "confidence": 1.0
        })
    
    return {"status": "success", "count": len(results), "results": results}

@app.post("/api/recognize")
async def recognize_api_alias(
    frame: UploadFile = File(...),
    class_id: str = Form("DEFAULT")
):
    """
    Alias for /recognize to support existing multi-part form frontend requests.
    """
    contents = await frame.read()
    nparr = np.frombuffer(contents, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    
    if img is None:
        raise HTTPException(status_code=400, detail="Could not decode image")
        
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    faces = FACE_CASCADE.detectMultiScale(gray, 1.1, 4, minSize=(30, 30))
    
    results = []
    for (x, y, w, h) in faces:
        results.append({
            "x1": int(x),
            "y1": int(y),
            "x2": int(x + w),
            "y2": int(y + h),
            "name": "Subject Detected",
            "confidence": 0.95
        })
    
    return {"status": "ok", "faces": results, "count": len(results)}

@app.post("/api/enroll")
async def mock_enroll():
    """Placeholder for enrollment logic when using lightweight backend."""
    return {"status": "success", "message": "Lightweight mode uses generic detection. Enrollment is simulated."}

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 10000))
    uvicorn.run(app, host="0.0.0.0", port=port)
