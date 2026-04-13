"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { Users, AlertCircle, EyeOff, Maximize2, Cpu, Loader2, Camera } from "lucide-react";
import { fetchClasses, fetchStudentsByClass, type Class } from "@/utils/insforge/client";
import { AI_RECOGNIZE_ENDPOINT, AI_START_SESSION_ENDPOINT, AI_STOP_CAMERA_ENDPOINT } from "@/utils/ai/service";

interface DetectionResult {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  score?: number;
  confidence: number;
  name: string;
  register_number?: string;
  student_id?: string;
}

interface KnownFacePayload {
  student_id: string;
  name: string;
  register_number: string;
  photo_url: string | null;
  class_id: string | null;
  encoding: number[] | null;
}

function drawClassicOverlay(canvas: HTMLCanvasElement, video: HTMLVideoElement, detections: DetectionResult[]) {
  const ctx = canvas.getContext("2d");
  if (!ctx || !video.videoWidth) return;

  const vw = canvas.width;
  const vh = canvas.height;
  
  ctx.clearRect(0, 0, vw, vh);

  if (detections.length === 0) return;

  detections.forEach((det) => {
    const { x1, y1, x2, y2 } = det;
    if (![x1, y1, x2, y2].every((value) => Number.isFinite(value)) || x2 <= x1 || y2 <= y1) {
      return;
    }
    const w = x2 - x1;
    const h = y2 - y1;
    const isIdentified = det.name && det.name !== "Unknown" && det.name !== "Unknown individual";
    const color = isIdentified ? "#00f5ff" : "#ff6b35";
    const confidence = Math.round(det.confidence * 100);

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    // Corner brackets style
    const len = 15;
    ctx.beginPath();
    ctx.moveTo(x1, y1 + len); ctx.lineTo(x1, y1); ctx.lineTo(x1 + len, y1);
    ctx.moveTo(x2 - len, y1); ctx.lineTo(x2, y1); ctx.lineTo(x2, y1 + len);
    ctx.moveTo(x1, y2 - len); ctx.lineTo(x1, y2); ctx.lineTo(x1 + len, y2);
    ctx.moveTo(x2 - len, y2); ctx.lineTo(x2, y2); ctx.lineTo(x2, y2 - len);
    ctx.stroke();

    // Banner background
    const bannerH = isIdentified ? 48 : 32;
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(x1, y1 - bannerH - 5, Math.max(w, 140), bannerH);

    // Top accent line
    ctx.fillStyle = color;
    ctx.fillRect(x1, y1 - bannerH - 5, Math.max(w, 140), 2);
    
    ctx.font = "bold 10px monospace";
    ctx.textAlign = "left";
    
    if (isIdentified) {
      // Show name
      ctx.fillStyle = "#ffffff";
      ctx.fillText(`ID: ${det.name.toUpperCase()}`, x1 + 8, y1 - bannerH + 12);
      // Show register number if available
      if (det.register_number) {
        ctx.fillStyle = "#94a3b8";
        ctx.fillText(`REG: ${det.register_number}`, x1 + 8, y1 - bannerH + 24);
      }
      // Show confidence
      ctx.fillStyle = color;
      ctx.fillText(`CONF: ${confidence}%`, x1 + 8, y1 - bannerH + (det.register_number ? 38 : 28));
    } else {
      ctx.fillStyle = color;
      ctx.fillText(`SCANNING...`, x1 + 8, y1 - bannerH + 10);
      ctx.fillText(`CONF: ${confidence}%`, x1 + 8, y1 - bannerH + 22);
    }

    ctx.restore();
  });
}

export default function LiveSessionPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const drawFrame = useRef<number>(0);
  const detectionsRef = useRef<DetectionResult[]>([]);
  
  const [streamActive, setStreamActive] = useState(false);
  const [detections, setDetections] = useState<DetectionResult[]>([]);
  const [recognizing, setRecognizing] = useState(false);
  const [recognizedCount, setRecognizedCount] = useState(0);
  const [totalMatched, setTotalMatched] = useState(0);
  const [backendStatus, setBackendStatus] = useState<"connecting" | "optimal" | "error">("connecting");
  const [classes, setClasses] = useState<Class[]>([]);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [knownFaces, setKnownFaces] = useState<KnownFacePayload[]>([]);
  const [studentsLoaded, setStudentsLoaded] = useState(0);

  useEffect(() => {
    startCamera();
    checkBackendHealth();
    fetchClasses()
      .then((items) => {
        setClasses(items);
        if (items.length > 0) {
          setSelectedClassId(items[0].id);
        }
      })
      .catch(() => setClasses([]));
    return () => stopCamera();
  }, []);

  const checkBackendHealth = async () => {
    try {
        const res = await fetch("/api/ai/service/health");
        if (res.ok) {
            const data = await res.json();
            setBackendStatus("optimal");
            if (data.cached_students !== undefined) {
                setStudentsLoaded(data.cached_students);
            }
        } else {
            setBackendStatus("error");
        }
    } catch {
        setBackendStatus("error");
    }
  };

  const renderLoop = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (video && canvas && streamActive) {
      drawClassicOverlay(canvas, video, detectionsRef.current);
    }
    drawFrame.current = requestAnimationFrame(renderLoop);
  }, [streamActive]);

  useEffect(() => {
    if (streamActive) {
      drawFrame.current = requestAnimationFrame(renderLoop);
      return () => cancelAnimationFrame(drawFrame.current);
    }
  }, [streamActive, renderLoop]);

  const startDetectionLoop = useCallback(() => {
    if (detectTimer.current) clearInterval(detectTimer.current);

    detectTimer.current = setInterval(async () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas || video.paused || !streamActive || !selectedClassId) return;

        setRecognizing(true);
        try {
            // Fix canvas dimensions if changed
            if (canvas.width !== video.videoWidth) {
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
            }

            // Capture frame as blob
            const offscreen = document.createElement("canvas");
            offscreen.width = video.videoWidth;
            offscreen.height = video.videoHeight;
            const tCtx = offscreen.getContext("2d");
            if (!tCtx) return;
            tCtx.drawImage(video, 0, 0);
            
            offscreen.toBlob(async (blob) => {
                if (!blob) return;
                const formData = new FormData();
                formData.append("frame", blob, "frame.jpg");
                formData.append("class_id", selectedClassId);

                const res = await fetch(AI_RECOGNIZE_ENDPOINT, {
                    method: "POST",
                    body: formData
                });

                if (res.ok) {
                    const responseData = await res.json();

                    // Backend now handles attendance recording - no need
                    // to call markAttendance from the frontend. This avoids
                    // duplicate entries and race conditions.

                    // Update overlay from faces array (bounding boxes)
                    if (Array.isArray(responseData.faces)) {
                        const results: DetectionResult[] = responseData.faces;
                        detectionsRef.current = results;
                        setDetections(results);
                        const matched = results.filter((f) => f.name !== "Unknown" && f.name !== "Unknown individual");
                        setRecognizedCount(matched.length);
                    } else if (Array.isArray(responseData.results)) {
                        // Fallback: use results array
                        const results: DetectionResult[] = responseData.results;
                        detectionsRef.current = results;
                        setDetections(results);
                        setRecognizedCount(results.filter((f) => f.name !== "Unknown").length);
                    }

                    // Update total matched count from backend response
                    if (responseData.total_matched !== undefined) {
                        setTotalMatched(responseData.total_matched);
                    }

                    setBackendStatus("optimal");
                } else {
                    // Try fallback to detection_state endpoint
                    try {
                        const stateRes = await fetch("/api/ai/service/detection_state");
                        const stateData = await stateRes.json();
                        if (Array.isArray(stateData.faces)) {
                            const results: DetectionResult[] = stateData.faces;
                            detectionsRef.current = results;
                            setDetections(results);
                            setRecognizedCount(results.filter((f) => f.name !== "Unknown" && f.name !== "Unknown individual").length);
                            setBackendStatus("optimal");
                        }
                    } catch {
                        setBackendStatus("error");
                    }
                }
                setRecognizing(false);
            }, "image/jpeg", 0.7);
        } catch (err) {
            console.error("Detection cycle error", err);
            setBackendStatus("error");
            setRecognizing(false);
        }
    }, 600);
  }, [streamActive, selectedClassId]);

  useEffect(() => {
    if (streamActive) {
      startDetectionLoop();
    }
  }, [streamActive, startDetectionLoop]);

  useEffect(() => {
    if (!selectedClassId) return;

    const initializeSession = async () => {
      const students = await fetchStudentsByClass(selectedClassId);
      const facesWithEncoding = students.filter((student) => !!student.face_encoding);
      setKnownFaces(
        facesWithEncoding.map((student) => ({
            student_id: student.id,
            name: student.name,
            register_number: student.register_number,
            photo_url: student.photo_url,
            class_id: student.class_id,
            encoding: student.face_encoding,
          }))
      );
      setStudentsLoaded(facesWithEncoding.length);

      const res = await fetch(`${AI_START_SESSION_ENDPOINT}?class_id=${selectedClassId}`, {
        method: "POST",
      });
      if (res.ok) {
        const data = await res.json();
        if (data.students_loaded !== undefined) {
          setStudentsLoaded(data.students_loaded);
        }
      }

      detectionsRef.current = [];
      setDetections([]);
      setRecognizedCount(0);
      setTotalMatched(0);
    };

    initializeSession().catch(() => setBackendStatus("error"));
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
    } catch (err) {}
  };

  const stopCamera = () => {
    if (detectTimer.current) clearInterval(detectTimer.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
    }
    fetch(AI_STOP_CAMERA_ENDPOINT, { method: "POST" }).catch(() => undefined);
    setStreamActive(false);
  };

  return (
    <>


      <div className="flex-1 overflow-y-auto w-full bg-slate-50 text-slate-800 p-6 font-sans min-h-screen">
        <div className="max-w-[1200px] mx-auto flex flex-col lg:flex-row gap-6">
          
          <div className="flex-1 lg:max-w-3xl flex flex-col gap-6">
            <div className="bg-white border border-slate-200 rounded-[1.25rem] p-4 shadow-[0_2px_10px_-3px_rgba(6,81,237,0.1)] flex flex-wrap items-center gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Active Session</p>
                <p className="text-sm text-slate-700">Select the class before recognition starts saving attendance.</p>
              </div>
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="ml-auto rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-400"
              >
                {classes.length === 0 && <option value="">No classes found</option>}
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative bg-[#cad3df] rounded-2xl overflow-hidden shadow-sm border border-[#e1e6ed] aspect-video w-full">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="absolute inset-0 w-full h-full object-cover"
              />
              <canvas
                ref={canvasRef}
                className="absolute inset-0 w-full h-full pointer-events-none z-10"
              />

              {streamActive && (
                <>
                  <div className="absolute top-4 left-4 z-20">
                    <div className="bg-slate-900/80 backdrop-blur border border-white/10 px-3 py-1.5 rounded-full flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                      <span className="text-[11px] font-bold text-white uppercase tracking-wider">LIVE</span>
                    </div>
                  </div>

                  <div className="absolute top-4 right-4 text-white z-20">
                     <div className="bg-slate-900/80 backdrop-blur px-3 py-1.5 rounded-lg border border-white/10 flex items-center gap-2 shadow-xl">
                        <Cpu size={14} className="text-cyan-400" />
                        <span className="text-[11px] font-bold">{detections.length} face(s) detected</span>
                     </div>
                  </div>
                  
                  <button className="absolute bottom-4 right-4 z-20 bg-slate-900/60 p-2 rounded-lg text-white hover:bg-slate-900 border border-white/10 transition-colors">
                      <Maximize2 size={16} />
                  </button>
                </>
              )}
            </div>

            <div>
               <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-3 flex items-center gap-2">
                   <span className="w-1.5 h-1.5 rounded-full bg-cyan-400"></span>
                   LIVE DETECTIONS &mdash; {detections.length} FACE(S)
               </h3>
               
               <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-sm">
                  {detections.map((det, i) => {
                     const confidence = Math.round((det.confidence ?? det.score ?? 0) * 100);
                     const isIdentified = det.name && det.name !== "Unknown" && det.name !== "Unknown individual";
                     return (
                        <div key={i} className={`border rounded-xl p-4 flex gap-4 items-center relative overflow-hidden ${isIdentified ? 'bg-emerald-50/50 border-emerald-200' : 'bg-slate-300/40 border-slate-200'}`}>
                            <div className={`w-12 h-12 rounded-lg flex items-center justify-center shrink-0 border ${isIdentified ? 'bg-emerald-500/10 border-emerald-500/20' : 'bg-orange-500/10 border-orange-500/20'}`}>
                               <Camera className={isIdentified ? "text-emerald-400" : "text-orange-400"} size={24} />
                           </div>
                           <div className="flex-1">
                               <div className="flex justify-between items-start mb-1">
                                   <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest leading-none">
                                      {isIdentified ? 'IDENTIFIED' : 'SCANNING'}
                                   </span>
                                   <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${isIdentified ? 'bg-emerald-400/20 text-emerald-600' : 'bg-orange-400/20 text-orange-600'}`}>
                                      {confidence}%
                                   </span>
                               </div>
                               <h4 className={`font-black text-[13px] mb-1 tracking-widest uppercase ${isIdentified ? 'text-emerald-600' : 'text-orange-500'}`}>
                                   {isIdentified ? det.name : "UNKNOWN FACE"}
                               </h4>
                               {isIdentified && det.register_number && (
                                 <p className="text-[10px] text-slate-500 mb-1">REG: {det.register_number}</p>
                               )}
                               <div className="w-full bg-slate-300 rounded-full h-1.5">
                                   <div className={`h-1.5 rounded-full ${isIdentified ? 'bg-emerald-500' : 'bg-orange-400'}`} style={{ width: `${confidence}%` }}></div>
                               </div>
                           </div>
                        </div>
                     );
                  })}
               </div>
            </div>
          </div>

          <div className="flex flex-col gap-6 w-full lg:w-80">
            <div className="bg-white border border-slate-200 rounded-[1.25rem] p-6 shadow-[0_2px_10px_-3px_rgba(6,81,237,0.1)]">
                <h3 className="font-bold flex items-center gap-2 text-slate-800 mb-6 pb-4 border-b border-slate-100">
                    <Users className="text-blue-500" size={20} /> Session Info
                </h3>
                
                <div className="space-y-4">
                    <div className="flex justify-between items-center text-sm">
                        <span className="text-slate-500 font-medium">Camera Feed</span>
                        <div className={`flex items-center gap-2 font-bold text-[11px] uppercase tracking-wider ${streamActive ? 'text-[#06c270]' : 'text-slate-400'}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${streamActive ? 'bg-[#06c270]' : 'bg-slate-400'}`}></span> {streamActive ? 'ACTIVE' : 'INACTIVE'}
                        </div>
                    </div>
                    <div className="w-full h-px bg-slate-100"></div>
                    <div className="flex justify-between items-center text-sm">
                        <span className="text-slate-500 font-medium">Students Loaded</span>
                        <span className="font-bold text-blue-600">{studentsLoaded}</span>
                    </div>
                    <div className="w-full h-px bg-slate-100"></div>
                    <div className="flex justify-between items-center text-sm">
                        <span className="text-slate-500 font-medium">Faces Seen</span>
                        <span className="font-bold text-slate-800">{detections.length}</span>
                    </div>
                    <div className="w-full h-px bg-slate-100"></div>
                    <div className="flex justify-between items-center text-sm">
                        <span className="text-slate-500 font-medium">Recognized</span>
                        <span className="font-bold text-[#06c270]">{recognizedCount}</span>
                    </div>
                    <div className="w-full h-px bg-slate-100"></div>
                    <div className="flex justify-between items-center text-sm">
                        <span className="text-slate-500 font-medium">AI Engine</span>
                        <div className="flex items-center gap-2">
                             {recognizing && <Loader2 size={10} className="animate-spin text-blue-500" />}
                             <span className="font-mono text-[10px] font-bold text-slate-700 tracking-wider">ARCFACE + INSIGHTFACE</span>
                        </div>
                    </div>
                    <div className="w-full h-px bg-slate-100"></div>
                    <div className="flex justify-between items-center text-sm">
                        <span className="text-slate-500 font-medium">Service Status</span>
                        <div className={`flex items-center gap-2 font-bold text-[11px] uppercase tracking-wider ${backendStatus === 'optimal' ? 'text-emerald-500' : backendStatus === 'connecting' ? 'text-amber-500' : 'text-red-500'}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${backendStatus === 'optimal' ? 'bg-emerald-500' : backendStatus === 'connecting' ? 'bg-amber-500' : 'bg-red-500'}`}></span> {backendStatus}
                        </div>
                    </div>
                </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-[1.25rem] p-6 shadow-[0_2px_10px_-3px_rgba(6,81,237,0.1)] flex-1 flex flex-col min-h-[300px]">
                <h3 className="font-bold flex items-center gap-2 text-slate-800 mb-6 pb-4 border-b border-slate-100">
                    <AlertCircle className="text-orange-500" size={20} /> Recent Alerts
                </h3>
                
                <div className="flex-1 flex flex-col items-center justify-center text-slate-300 gap-3">
                    <EyeOff size={32} />
                    <p className="text-sm font-medium">No live alerts</p>
                </div>
                
                <div className="pt-4 border-t border-slate-100 text-center">
                    <Link href="/reports" className="text-xs font-bold text-blue-600 hover:text-blue-700 transition-colors">
                        View Validation Queue &rarr;
                    </Link>
                </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
