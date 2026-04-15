import * as faceapi from 'face-api.js';

/**
 * AI Service for Frontend-only Face Recognition Demo.
 * Uses face-api.js to process video frames in the browser.
 */

// Weights/Models base path
const MODEL_URL = 'https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights/';

export interface MatchResult {
  label: string;
  distance: number;
  confidence: number;
  box: faceapi.Box;
  landmarks?: faceapi.FaceLandmarks68;
}

export class DemoAIService {
  private static matcher: faceapi.FaceMatcher | null = null;
  private static isInitialized = false;

  /**
   * Load required models from CDN.
   * Only needs to be called once.
   */
  static async init() {
    if (this.isInitialized) return;
    
    try {
      await Promise.all([
        faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
      ]);
      this.isInitialized = true;
      console.log('AI Models initialized successfully');
    } catch (err) {
      console.error('Failed to load AI models', err);
      throw err;
    }
  }

  /**
   * Train the matcher with a list of student photos.
   * This is done once per session.
   */
  static async prepareMatcher(students: { name: string; photo_url: string }[]) {
    const labeledDescriptors = await Promise.all(
      students.map(async (student) => {
        try {
          // Bypass faceapi.fetchImage strict MIME checking (fixes 'octet-stream' errors)
          const res = await fetch(student.photo_url);
          if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
          const blob = await res.blob();
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
              const image = new Image();
              image.onload = () => resolve(image);
              image.onerror = reject;
              image.src = URL.createObjectURL(blob);
          });
          const detection = await faceapi
            .detectSingleFace(img)
            .withFaceLandmarks()
            .withFaceDescriptor();
          
          if (!detection) {
            console.warn(`No face detected for student: ${student.name}`);
            return null;
          }
          
          return new faceapi.LabeledFaceDescriptors(student.name, [detection.descriptor]);
        } catch (err) {
          console.error(`Error processing photo for ${student.name}:`, err);
          return null;
        }
      })
    );

    const validDescriptors = labeledDescriptors.filter((d): d is faceapi.LabeledFaceDescriptors => d !== null);
    
    if (validDescriptors.length > 0) {
      this.matcher = new faceapi.FaceMatcher(validDescriptors, 0.6);
    }
  }

  /**
   * Detect and recognize faces in a video/image element.
   */
  static async recognize(videoEl: HTMLVideoElement | HTMLImageElement): Promise<MatchResult[]> {
    if (!this.isInitialized) throw new Error('AI Engine not initialized');

    const detections = await faceapi
      .detectAllFaces(videoEl)
      .withFaceLandmarks()
      .withFaceDescriptors();

    if (!this.matcher) return [];

    return detections.map((d) => {
      const bestMatch = this.matcher!.findBestMatch(d.descriptor);
      const confidence = 1 - bestMatch.distance;
      
      return {
        label: bestMatch.label,
        distance: bestMatch.distance,
        confidence: Number((confidence * 100).toFixed(2)),
        box: d.detection.box,
        landmarks: d.landmarks,
      };
    });
  }

  /**
   * Static helper for simulated Attention detection
   */
  static async getAttentionStatus(videoEl: HTMLVideoElement) {
    // Simple pose simulation logic based on landmark bounding box
    // For demo, we'll return simulated status
    return {
      isAttentive: true,
      sleepScore: 0.1,
    };
  }
}
