import logging
import cv2
import numpy as np
import base64
from core.config import config

logger = logging.getLogger(__name__)

# Try importing InsightFace, but provide a graceful fallback
try:
    from insightface.app import FaceAnalysis
    # Read model variant from config, fallback to buffalo_l
    model_cfg = config.get("model", {})
    variant = model_cfg.get("variant", "buffalo_l")
    
    # Initialize the ArcFace model for feature extraction
    app = FaceAnalysis(name=variant, providers=['CPUExecutionProvider'])
    app.prepare(ctx_id=0, det_size=(640, 640))
    INSIGHTFACE_AVAILABLE = True
    logger.info(f"InsightFace ({variant}) loaded successfully.")
except Exception as e:
    INSIGHTFACE_AVAILABLE = False
    logger.warning(f"Failed to load InsightFace ({e}). Face encodings will be mocked for demo purposes.")

def get_face_encoding(image_base64: str) -> list[float]:
    """
    Extracts face embedding (ArcFace) from a base64 string.
    Returns a 512-D float array (as a list) for the largest face detected.
    """
    try:
        # Decode base64
        encoded_data = image_base64.split(',')[1] if ',' in image_base64 else image_base64
        nparr = np.frombuffer(base64.b64decode(encoded_data), np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

        if img is None:
            raise ValueError("No valid image provided.")

        if not INSIGHTFACE_AVAILABLE:
            raise RuntimeError("InsightFace model unavailable. Check your environment.")

        # Run InsightFace
        faces = app.get(img)
        if not faces or len(faces) == 0:
            raise ValueError("No face detected in the image.")
            
        # Get the largest face
        largest_face = max(faces, key=lambda f: (f.bbox[2]-f.bbox[0]) * (f.bbox[3]-f.bbox[1]))
        
        # Normed embedding is usually 512-D float32
        embedding = largest_face.normed_embedding
        if embedding is None or len(embedding) == 0:
            raise ValueError("Could not extract embedding from the face.")
            
        return embedding.tolist()
        
    except Exception as e:
        logger.error(f"Error computing face encoding: {e}")
        raise e

