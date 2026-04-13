import logging
import cv2
import numpy as np
import base64

logger = logging.getLogger(__name__)

# Try importing InsightFace, but provide a graceful fallback
try:
    from insightface.app import FaceAnalysis
    # Initialize the ArcFace model for feature extraction
    app = FaceAnalysis(name="buffalo_l", providers=['CPUExecutionProvider'])
    app.prepare(ctx_id=0, det_size=(640, 640))
    INSIGHTFACE_AVAILABLE = True
    logger.info("InsightFace loaded successfully.")
except Exception as e:
    INSIGHTFACE_AVAILABLE = False
    logger.warning(f"Failed to load InsightFace ({e}). Face encodings will be mocked for demo purposes.")


# ── Image Quality Analysis ─────────────────────────────────────────────────────

def assess_image_quality(img: np.ndarray) -> dict:
    """
    Assess image quality for face recognition reliability.
    Returns dict with low_light, blur_detected, brightness, blur_score.
    """
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    # Brightness check (mean of grayscale)
    brightness = float(np.mean(gray))
    low_light = brightness < 60  # threshold for low-light

    # Blur detection using Laplacian variance
    laplacian_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    blur_detected = laplacian_var < 80  # threshold for blurry images

    return {
        "brightness": round(brightness, 1),
        "low_light": low_light,
        "blur_score": round(laplacian_var, 1),
        "blur_detected": blur_detected,
    }


def preprocess_image(img: np.ndarray) -> np.ndarray:
    """
    Apply preprocessing to improve face detection under adverse conditions:
    - Enhance contrast for low-light images using CLAHE
    - Mild denoising for noisy/low-quality images
    """
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    brightness = float(np.mean(gray))

    result = img.copy()

    # Low-light enhancement using CLAHE on L channel in LAB color space
    if brightness < 80:
        lab = cv2.cvtColor(result, cv2.COLOR_BGR2LAB)
        l_channel, a_channel, b_channel = cv2.split(lab)
        clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8))
        l_enhanced = clahe.apply(l_channel)
        lab_enhanced = cv2.merge([l_enhanced, a_channel, b_channel])
        result = cv2.cvtColor(lab_enhanced, cv2.COLOR_LAB2BGR)
        logger.debug("Applied CLAHE enhancement for low-light frame.")

    # Mild denoising (only if image is not too large to avoid latency)
    h, w = result.shape[:2]
    if h * w < 1920 * 1080:
        result = cv2.fastNlMeansDenoisingColored(result, None, 5, 5, 7, 21)

    return result


def get_face_encoding(image_base64: str) -> list[float]:
    """
    Extracts face embedding (ArcFace) from a base64 string.
    Returns a 512-D float array (as a list) for the largest face detected.
    Applies preprocessing for low-light/blur conditions.
    """
    try:
        # Decode base64
        encoded_data = image_base64.split(',')[1] if ',' in image_base64 else image_base64
        nparr = np.frombuffer(base64.b64decode(encoded_data), np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

        if img is None:
            raise ValueError("Could not decode image from base64 data.")

        if not INSIGHTFACE_AVAILABLE:
            raise RuntimeError("InsightFace model unavailable. Install insightface and ensure the model loads successfully.")

        # Assess quality and preprocess if needed
        quality = assess_image_quality(img)
        if quality["low_light"] or quality["blur_detected"]:
            logger.info(
                f"Image quality issues detected - brightness: {quality['brightness']}, "
                f"blur_score: {quality['blur_score']}. Applying preprocessing."
            )
            img = preprocess_image(img)

        # Run InsightFace
        faces = app.get(img)
        if not faces:
            raise ValueError("No face detected in the image. Please ensure your face is clearly visible with adequate lighting.")
            
        if len(faces) > 1:
            logger.info(f"Multiple faces detected ({len(faces)}), using the largest one.")

        # Get the largest face
        largest_face = max(faces, key=lambda f: (f.bbox[2]-f.bbox[0]) * (f.bbox[3]-f.bbox[1]))
        
        # Normed embedding is usually 512-D float32
        embedding = largest_face.normed_embedding
        if embedding is None:
            raise ValueError("Could not extract embedding from the face.")
            
        return embedding.tolist()
        
    except Exception as e:
        logger.error(f"Error computing face encoding: {e}")
        raise e


def get_face_encoding_from_frame(frame: np.ndarray) -> tuple[list[float] | None, dict]:
    """
    Extract face encoding from an already-decoded BGR frame.
    Returns (encoding_list_or_None, quality_info_dict).
    """
    quality = assess_image_quality(frame)
    processed = frame
    if quality["low_light"] or quality["blur_detected"]:
        processed = preprocess_image(frame)

    if not INSIGHTFACE_AVAILABLE:
        return None, quality

    try:
        faces = app.get(processed)
        if not faces:
            return None, quality
        largest = max(faces, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))
        emb = largest.normed_embedding
        if emb is None:
            return None, quality
        return emb.tolist(), quality
    except Exception as e:
        logger.error(f"Frame encoding error: {e}")
        return None, quality
