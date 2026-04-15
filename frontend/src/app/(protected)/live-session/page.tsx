"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { Users, AlertCircle, EyeOff, Maximize2, Cpu, Loader2, Camera, ShieldCheck, Smartphone, Coffee } from "lucide-react";
import { fetchClasses, fetchStudentsByClass, markAttendance, type Class } from "@/utils/insforge/client";
import { AI_RECOGNIZE_ENDPOINT, AI_START_SESSION_ENDPOINT, AIEngine } from "@/utils/ai/service";

export interface RecognitionResult {
  label: string;
  confidence: number; // percentage
  box: { x: number; y: number; width: number; height: number };
  anomaly?: string;
  landmarks?: any;
}

function drawHUD(canvas: HTMLCanvasElement, detections: RecognitionResult[]) {
  const ctx = canvas.getContext("2d");
  if (!ctx || canvas.width === 0) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  detections.forEach((det) => {
    const { x, y, width, height } = det.box;
    const isIdentified = det.label !== "unknown" && det.label !== "Unknown";
    const color = det.anomaly ? "#ff1a1a" : (isIdentified ? "#0df0e3" : "#00ffff");
    
    ctx.save();
    
    // 1. Draw Landmarks 
    if (det.landmarks && det.landmarks.positions) {
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.6;
      det.landmarks.positions.forEach((pt: any) => {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.2, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1.0;
    }

    // 2. Bounding Box
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, width, height);

    // 3. Label underneath
    if (isIdentified || det.label || det.anomaly) {
        ctx.font = "bold 11px monospace";
        const labelText = det.anomaly ? `ALARM: ${det.anomaly}` : `IDENTIFIED: ${det.label.toUpperCase()}`;
        const confText = `CONFIDENCE: ${det.confidence}%`;
        
        const padding = 8;
        const textWidth = Math.max(ctx.measureText(labelText).width, ctx.measureText(confText).width);
        const bgW = textWidth + padding * 2;
        const bgH = 36;
        const bgX = x; // Start right under the box
        const bgY = y + height + 4; // Add a small gap

        // Badge Background
        ctx.fillStyle = "#0f172a"; // slate-900 background
        ctx.fillRect(bgX, bgY, bgW, bgH);

        // Badge Content
        ctx.fillStyle = "white";
        ctx.fillText(labelText, bgX + padding, bgY + 14);
        
        ctx.fillStyle = color; // Cyan confidence text
        ctx.fillText(confText, bgX + padding, bgY + 28);
    }

    ctx.restore();
  });
}

export default function LiveSessionPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const drawFrame = useRef<number>(0);
  const animationRef = useRef<number>(0);
  const detectionsRef = useRef<RecognitionResult[]>([]);
  
  const [streamActive, setStreamActive] = useState(false);
  const [detections, setDetections] = useState<RecognitionResult[]>([]);
  const [recognizing, setRecognizing] = useState(false);
  const [recognizedCount, setRecognizedCount] = useState(0);
  const [backendStatus, setBackendStatus] = useState<"connecting" | "optimal" | "error">("connecting");
  const [classes, setClasses] = useState<Class[]>([]);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [students, setStudents] = useState<any[]>([]);
  const [anomaly, setAnomaly] = useState<string | null>(null);
  const markedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let mounted = true;
    const init = async () => {
        try {
            await AIEngine.loadModels();
            const items = await fetchClasses();
            if (mounted) {
              setClasses(items);
              if (items.length > 0) setSelectedClassId(items[0].id);
              setBackendStatus("optimal");
            }
        } catch {
            if (mounted) setBackendStatus("error");
        }
    };
    init();
    startCamera();
    return () => {
      mounted = false;
      stopCamera();
    };
  }, []);

  const renderLoop = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (video && canvas && streamActive) {
      if (canvas.width !== video.clientWidth) {
           canvas.width = video.clientWidth;
           canvas.height = video.clientHeight;
      }
      drawHUD(canvas, detectionsRef.current);
    }
    drawFrame.current = requestAnimationFrame(renderLoop);
  }, [streamActive]);

  useEffect(() => {
    if (streamActive) {
      drawFrame.current = requestAnimationFrame(renderLoop);
      return () => cancelAnimationFrame(drawFrame.current);
    }
  }, [streamActive, renderLoop]);

  useEffect(() => {
    if (!streamActive || !selectedClassId) return;

    const processFrame = async () => {
        const video = videoRef.current;
        if (!video || video.paused) return;

        try {
            const data = await AIEngine.recognize(video);
            if (data && (data.status === 'ok' || data.status === 'success')) {
                const resultsArray = data.results || data.faces || [];
                const newDetections: RecognitionResult[] = resultsArray.map((r: any) => {
                     let finalLabel = r.name && r.name.toLowerCase() !== "subject detected" && r.name.toLowerCase() !== "face detected" ? r.name : "Face Detected";
                     let confPct = Math.round((r.confidence || 0) * 100);
                     let isAnomaly = r.anomaly || null;
                     
                     if (finalLabel !== "Unknown" && finalLabel !== "unknown" && finalLabel !== "Face Detected") {
                         if (confPct >= 70) {
                             // Regular match
                         } else if (confPct >= 55) {
                             finalLabel = `${finalLabel} (Low Conv)`;
                         } else {
                             finalLabel = "Face Detected";
                         }
                     }

                     return {
                         label: finalLabel,
                         confidence: confPct,
                         box: {
                             x: r.x1 !== undefined ? r.x1 : (r.bbox ? r.bbox[3] : 0),
                             y: r.y1 !== undefined ? r.y1 : (r.bbox ? r.bbox[0] : 0),
                             width: r.x2 !== undefined ? r.x2 - r.x1 : (r.bbox ? r.bbox[1] - r.bbox[3] : 0),
                             height: r.y2 !== undefined ? r.y2 - r.y1 : (r.bbox ? r.bbox[2] - r.bbox[0] : 0)
                         },
                         anomaly: isAnomaly,
                         landmarks: r.landmarks
                     };
                });

                detectionsRef.current = newDetections;
                setDetections(newDetections);
                
                // Stats
                let identifiedCount = 0;
                newDetections.forEach(res => {
                    const isIdentified = res.label !== "Unknown" && res.label !== "unknown" && res.label !== "Face Detected" && !res.label.includes("Low");
                    if (isIdentified) {
                        identifiedCount++;
                        if (!markedRef.current.has(res.label)) {
                            const studentObj = students.find(s => s.name === res.label);
                            if (studentObj) {
                                markedRef.current.add(res.label);
                                markAttendance({
                                    student_id: studentObj.id,
                                    class_id: selectedClassId,
                                    period: "LIVE_SESSION",
                                    confidence: res.confidence / 100,
                                }).catch(() => {
                                    markedRef.current.delete(res.label);
                                });
                            }
                        }
                    }
                });
                setRecognizedCount(identifiedCount);
            } else if (data && data.status === 'error') {
                 setAnomaly(data.message || "RECOGNITION ERROR");
            } else {
                 setAnomaly(null);
                 setDetections([]);
                 detectionsRef.current = [];
                 setRecognizedCount(0);
            }
        } catch (err) {
            console.error("Frame processing error:", err);
            setAnomaly("CONNECTION LOST");
        }

        animationRef.current = requestAnimationFrame(processFrame);
    };

    animationRef.current = requestAnimationFrame(processFrame);
    return () => cancelAnimationFrame(animationRef.current);
  }, [streamActive, selectedClassId, students]);

  useEffect(() => {
    if (!selectedClassId) return;
    const prepare = async () => {
      setRecognizing(true);
      const studentData = await fetchStudentsByClass(selectedClassId);
      setStudents(studentData);
      const training = studentData
          .filter(s => s.photo_url)
          .map(s => ({ name: s.name, photo_url: s.photo_url! }));
      
      await AIEngine.train(training);
      setRecognizing(false);
      markedRef.current.clear();
    };
    prepare().catch(() => setBackendStatus("error"));
  }, [selectedClassId]);

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setStreamActive(true);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
    }
    setStreamActive(false);
  };

  return (
    <div className="flex-1 bg-slate-50 min-h-screen overflow-y-auto w-full font-sans">
      <div className="max-w-7xl mx-auto p-4 lg:p-8 flex flex-col xl:flex-row gap-6">
        
        {/* Left Area (Video & Detections) */}
        <div className="flex-1 flex flex-col gap-6 w-full xl:w-auto">
          
          <div className="flex justify-between items-center bg-white p-4 rounded-2xl shadow-sm border border-slate-200">
             <div className="flex gap-4 items-center">
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="bg-slate-50 border border-slate-300 text-slate-800 rounded-lg px-4 py-2 font-medium max-w-xs focus:ring-2 focus:ring-cyan-500 focus:outline-none"
                >
                  {classes.length === 0 && <option value="">No classes found</option>}
                  {classes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                {recognizing && <Loader2 size={20} className="animate-spin text-slate-400" />}
             </div>
          </div>

          <div className="relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 shadow-md aspect-video group w-full">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="absolute inset-0 w-full h-full object-cover"
            />
            <canvas
              ref={canvasRef}
              className="absolute inset-0 w-full h-full z-20 pointer-events-none"
            />
            
            {/* Top Left Badge */}
            <div className="absolute top-4 left-4 z-30 bg-gray-900/80 backdrop-blur-sm text-white rounded-full pl-3 pr-4 py-1.5 flex items-center gap-2">
              <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
              <span className="text-xs font-bold uppercase tracking-wider">LIVE</span>
            </div>

            {/* Top Right Badge */}
            <div className="absolute top-4 right-4 z-30 bg-gray-900/80 backdrop-blur-sm text-white rounded-md px-3 py-1.5 flex items-center gap-2">
              <Cpu size={14} className="text-cyan-400" />
              <span className="text-xs font-medium tracking-wide">{detections.length} face(s) detected</span>
            </div>

            {/* Bottom Right Maximize icon */}
            <button className="absolute bottom-4 right-4 z-30 bg-gray-900/80 backdrop-blur-sm text-white p-2 rounded-md hover:bg-gray-800 transition shadow-lg pointer-events-auto">
              <Maximize2 size={16} />
            </button>
          </div>

          <div className="flex flex-col gap-3">
             <div className="flex items-center gap-2 pt-2">
                <div className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">LIVE DETECTIONS - {detections.length} FACE(S)</span>
             </div>
             
             <div className="flex flex-wrap gap-4">
               {detections.map((det, idx) => (
                 <div key={idx} className="flex gap-4 items-center bg-[#b1c3c9]/30 border border-[#b1c3c9]/60 rounded-xl px-4 py-3 min-w-[240px]">
                   <div className="p-2 border border-cyan-400/40 rounded-md">
                     <Cpu size={18} className="text-cyan-500" />
                   </div>
                   <div className="flex-1">
                      <div className="flex justify-between items-center mb-1">
                         <span className="text-xs font-semibold text-slate-500 uppercase">IDENTIFIED</span>
                         <span className="text-xs font-bold text-white bg-cyan-400/50 px-2 py-0.5 rounded-md">{det.confidence}%</span>
                      </div>
                      <div className="text-sm font-bold text-[#06c270] uppercase truncate max-w-[140px] drop-shadow-sm">{det.label}</div>
                      <div className="h-1 bg-slate-300 rounded-full mt-2 overflow-hidden w-full">
                         <div className="h-full bg-[#06c270]" style={{ width: `${det.confidence}%` }} />
                      </div>
                   </div>
                 </div>
               ))}
             </div>
          </div>
        </div>

        {/* Right Area (Side Panels) */}
        <div className="xl:w-80 flex flex-col gap-6 w-full">
          
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200">
            <h2 className="flex items-center gap-2 font-bold text-slate-800 pb-4 border-b border-slate-100 mb-4">
              <Users size={18} className="text-blue-500" />
              Session Info
            </h2>
            
            <div className="flex flex-col gap-4 text-sm font-medium text-slate-600">
              <div className="flex justify-between items-center">
                <span>Camera Feed</span>
                <span className="flex items-center gap-1.5 text-xs font-bold text-[#06c270] uppercase">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#06c270]"></div> ACTIVE
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span>Face Detection</span>
                <span className="flex items-center gap-1.5 text-xs font-bold text-[#06c270] uppercase">
                  <div className="w-1.5 h-1.5 rounded-full bg-[#06c270]"></div> READY
                </span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-slate-50">
                <span>Faces Seen</span>
                <span className="font-bold text-slate-900">{detections.length}</span>
              </div>
              <div className="flex justify-between items-center">
                <span>Recognized</span>
                <span className="font-bold text-[#06c270]">{recognizedCount}</span>
              </div>
              <div className="flex justify-between items-center pt-2">
                <span>AI Engine</span>
                <span className="text-xs font-mono font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded">Browser AI</span>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 flex-1">
            <h2 className="flex items-center gap-2 font-bold text-slate-800 pb-4 border-b border-slate-100 mb-6">
              <AlertCircle size={18} className="text-orange-500" />
              Recent Alerts
            </h2>
            
            {anomaly ? (
              <div className="flex flex-col gap-2 items-center text-center p-4 bg-red-50 text-red-600 rounded-lg border border-red-100">
                 <AlertCircle size={24} />
                 <span className="text-sm font-semibold">{anomaly}</span>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 text-slate-400 py-8">
                <EyeOff size={32} strokeWidth={1.5} className="opacity-50" />
                <p className="text-sm font-medium">No live alerts</p>
                <Link href="#" className="text-xs font-semibold text-blue-500 mt-2 hover:underline">
                  View Validation Queue &rarr;
                </Link>
              </div>
            )}
          </div>
          
        </div>
      </div>
    </div>
  );
}
