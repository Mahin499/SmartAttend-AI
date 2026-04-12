import os
import base64
import json
from enum import Enum
from typing import List, Optional

import cv2
import numpy as np
import face_recognition
from scipy.spatial import distance as dist

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import google.generativeai as genai
from dotenv import load_dotenv

load_dotenv()

# Setup Gemini AI
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if GEMINI_API_KEY:
    genai.configure(api_key=GEMINI_API_KEY)
    
app = FastAPI(title="Smart AI Attendance - Microservice")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# EAR Constants
EYE_AR_THRESH = 0.25
EYE_AR_CONSEC_FRAMES = 5

class AttentionStatus(str, Enum):
    ATTENTIVE = "Attentive"
    DISTRACTED = "Distracted"
    DROWSY = "Drowsy"
    SLEEPING = "Sleeping"

def eye_aspect_ratio(eye):
    A = dist.euclidean(eye[1], eye[5])
    B = dist.euclidean(eye[2], eye[4])
    C = dist.euclidean(eye[0], eye[3])
    ear = (A + B) / (2.0 * C)
    return ear

def base64_to_image(base64_string: str):
    if base64_string.startswith("data:image"):
        base64_string = base64_string.split(",")[1]
    img_data = base64.b64decode(base64_string)
    nparr = np.frombuffer(img_data, np.uint8)
    return cv2.imdecode(nparr, cv2.IMREAD_COLOR)

class EnrollRequest(BaseModel):
    student_id: str
    image_base64: str

@app.get("/health")
def health_check():
    return {"status": "ok", "service": "Smart AI Attendance"}

@app.post("/api/enroll")
async def enroll_face(req: EnrollRequest):
    img = base64_to_image(req.image_base64)
    rgb_img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
    encodings = face_recognition.face_encodings(rgb_img)
    if not encodings:
        raise HTTPException(status_code=400, detail="No face found in image")
    
    return {
        "status": "success",
        "student_id": req.student_id,
        "encoding": encodings[0].tolist()
    }

class KnownEncoding(BaseModel):
    student_id: str
    register_number: str
    encoding: List[float]

class RecognizeRequest(BaseModel):
    image_base64: str
    known_faces: List[KnownEncoding]
    confidence_threshold: float = 60.0

@app.post("/api/recognize")
async def recognize_face(req: RecognizeRequest):
    img = base64_to_image(req.image_base64)
    rgb_img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
    
    face_locations = face_recognition.face_locations(rgb_img)
    face_encodings = face_recognition.face_encodings(rgb_img, face_locations)
    face_landmarks_list = face_recognition.face_landmarks(rgb_img, face_locations)

    results = []

    for i, (face_encoding, face_location) in enumerate(zip(face_encodings, face_locations)):
        top, right, bottom, left = face_location
        face_info = {
            "bbox": [top, right, bottom, left],
            "attention_status": AttentionStatus.ATTENTIVE,
            "sleep_score": 0.0,
            "match": None
        }

        # Match face
        if req.known_faces:
            known_encs = [np.array(kf.encoding) for kf in req.known_faces]
            face_distances = face_recognition.face_distance(known_encs, face_encoding)
            best_match_index = np.argmin(face_distances)
            
            # Distance 0 = 100% confidence, Distance 0.6 (cutoff) is roughly 60% confidence mapping depending on scale. Let's make it simpler:
            best_distance = face_distances[best_match_index]
            confidence = max(0.0, min(100.0, (1.0 - best_distance) * 100))

            if confidence >= req.confidence_threshold:
                face_info["match"] = {
                    "student_id": req.known_faces[best_match_index].student_id,
                    "register_number": req.known_faces[best_match_index].register_number,
                    "confidence": confidence,
                    "validation_source": "Auto-Match"
                }

        # Sleep/Attention detection
        if len(face_landmarks_list) > i:
            landmarks = face_landmarks_list[i]
            if "left_eye" in landmarks and "right_eye" in landmarks:
                left_eye = landmarks["left_eye"]
                right_eye = landmarks["right_eye"]
                
                # We need full coordinate mapping for scipy dist though, face_recognition gives list of tuples.
                ear_left = eye_aspect_ratio(left_eye)
                ear_right = eye_aspect_ratio(right_eye)
                ear = (ear_left + ear_right) / 2.0
                
                # Map EAR to sleep score (e.g., ear 0.3 = 0% sleep, ear 0.15 = 100% sleep)
                sleep_score = max(0.0, min(100.0, ((EYE_AR_THRESH - ear) / EYE_AR_THRESH) * 100))
                face_info["sleep_score"] = float(sleep_score)

                if ear < EYE_AR_THRESH - 0.05:
                    face_info["attention_status"] = AttentionStatus.SLEEPING
                elif ear < EYE_AR_THRESH:
                    face_info["attention_status"] = AttentionStatus.DROWSY
                elif sleep_score > 10:
                    face_info["attention_status"] = AttentionStatus.DISTRACTED
                else:
                    face_info["attention_status"] = AttentionStatus.ATTENTIVE

        results.append(face_info)

    return {"status": "success", "results": results}

class GeminiValidateRequest(BaseModel):
    image_base64: str
    expected_student_name: str

@app.post("/api/validate_gemini")
async def validate_gemini(req: GeminiValidateRequest):
    if not GEMINI_API_KEY:
        raise HTTPException(status_code=500, detail="Gemini API key not configured")

    try:
        # Decode image
        image_data = req.image_base64
        if image_data.startswith("data:image"):
            image_data = image_data.split(",")[1]
        image_bytes = base64.b64decode(image_data)

        # Build Gemini model
        model = genai.GenerativeModel("gemini-2.0-flash")

        # Use inline image data
        image_part = {
            "inline_data": {
                "mime_type": "image/jpeg",
                "data": image_data
            }
        }

        prompt = f"""You are an AI attendance validation system. Analyze this image and answer the following:
1. Is this a real person's face captured via webcam, or a spoofing attempt (e.g., photo-of-a-photo, screen, mask)?
2. Does the person appear to be named "{req.expected_student_name}" based on visible ID or any contextual clues?
3. Are there any anomalies (glasses, disguise, obstructions covering face)?

Respond with a valid JSON object only in this exact format:
{{
  "is_real_person": true or false,
  "is_anomaly": true or false,
  "confidence": number between 0 and 100,
  "reasoning": "brief explanation in one sentence"
}}"""

        response = model.generate_content([prompt, image_part])
        response_text = response.text.strip()

        # Extract JSON from response
        if "```json" in response_text:
            response_text = response_text.split("```json")[1].split("```")[0].strip()
        elif "```" in response_text:
            response_text = response_text.split("```")[1].split("```")[0].strip()

        parsed = json.loads(response_text)

        return {
            "status": "success",
            "validation_source": "Gemini AI",
            "confidence": parsed.get("confidence", 75.0),
            "is_anomaly": parsed.get("is_anomaly", False),
            "is_real_person": parsed.get("is_real_person", True),
            "reasoning": parsed.get("reasoning", "Gemini validation completed.")
        }

    except json.JSONDecodeError:
        # Gemini responded but not in expected JSON — still return partial result
        return {
            "status": "success",
            "validation_source": "Gemini AI",
            "confidence": 70.0,
            "is_anomaly": False,
            "is_real_person": True,
            "reasoning": "Gemini responded but JSON parsing failed. Defaulting to valid."
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Gemini API error: {str(e)}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
