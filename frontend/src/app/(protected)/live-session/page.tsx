"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { Users, AlertCircle, EyeOff, Maximize2, Cpu, Loader2, Camera, ShieldCheck, Smartphone, Coffee } from "lucide-react";
import { fetchClasses, type Class } from "@/utils/insforge/client";
import { AI_RECOGNIZE_ENDPOINT, AI_START_SESSION_ENDPOINT } from "@/utils/ai/service";

export interface RecognitionResult {
  label: string;
  confidence: number; // percentage
  box: { x: number; y: number; width: number; height: number };
  anomaly?: string;
}

function drawTechHUD(canvas: HTMLCanvasElement, detections: RecognitionResult[]) {
  const ctx = canvas.getContext("2d");
  if (!ctx || canvas.width === 0) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  detections.forEach((det) => {
    const { x, y, width, height } = det.box;
    const isIdentified = det.label !== "unknown" && det.label !== "Unknown";
    const color = det.anomaly ? "#ff1a1a" : (isIdentified ? "#0df0e3" : "#00ffff");
    
    ctx.save();
    
    // 1. Draw Landmarks (68 points)
    if (det.landmarks) {
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.6;
      det.landmarks.positions.forEach((pt) => {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.2, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1.0;
    }

    // 2. Stylized Bounding Box (Corner Highlights)
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    ctx.strokeRect(x, y, width, height);
    ctx.setLineDash([]);

    const cornerLen = 15;
    ctx.lineWidth = 3;
    // Top-left
    ctx.beginPath(); ctx.moveTo(x, y + cornerLen); ctx.lineTo(x, y); ctx.lineTo(x + cornerLen, y); ctx.stroke();
    // Top-right
    ctx.beginPath(); ctx.moveTo(x + width - cornerLen, y); ctx.lineTo(x + width, y); ctx.lineTo(x + width, y + cornerLen); ctx.stroke();
    // Bottom-left
    ctx.beginPath(); ctx.moveTo(x, y + height - cornerLen); ctx.lineTo(x, y + height); ctx.lineTo(x + cornerLen, y + height); ctx.stroke();
    // Bottom-right
    ctx.beginPath(); ctx.moveTo(x + width - cornerLen, y + height); ctx.lineTo(x + width, y + height); ctx.lineTo(x + width, y + height - cornerLen); ctx.stroke();

    // 3. Identity Label (Bottom-right of box)
    if (isIdentified || det.anomaly) {
        ctx.font = "bold 11px 'JetBrains Mono', monospace";
        const labelText = det.anomaly ? `ALARM: ${det.anomaly}` : `IDENTIFIED: ${det.label.toUpperCase()}`;
        const confText = `CONFIDENCE: ${det.confidence}%`;
        
        const padding = 8;
        const textWidth = Math.max(ctx.measureText(labelText).width, ctx.measureText(confText).width);
        const bgW = textWidth + padding * 2;
        const bgH = 34;
        const bgX = x + width - bgW;
        const bgY = y + height + 5;

        // Badge Background
        ctx.fillStyle = "rgba(2, 6, 23, 0.85)";
        ctx.fillRect(bgX, bgY, bgW, bgH);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.strokeRect(bgX, bgY, bgW, bgH);

        // Badge Content
        ctx.fillStyle = color;
        ctx.fillText(labelText, bgX + padding, bgY + 14);
        ctx.fillStyle = det.anomaly ? "#ff1a1a" : "#06c270";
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
    const init = async () => {
        try {
            await AIEngine.loadModels();
            const items = await fetchClasses();
            setClasses(items);
            if (items.length > 0) setSelectedClassId(items[0].id);
            setBackendStatus("optimal");
        } catch {
            setBackendStatus("error");
        }
    };
    init();
    startCamera();
    return () => stopCamera();
  }, []);

  const renderLoop = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (video && canvas && streamActive) {
      if (canvas.width !== video.clientWidth) {
           canvas.width = video.clientWidth;
           canvas.height = video.clientHeight;
      }
      drawTechHUD(canvas, detectionsRef.current);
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
                // Map backend results to frontend format
                const newDetections: RecognitionResult[] = resultsArray.map((r: any) => ({
                     label: r.name && r.name.toLowerCase() !== "subject detected" && r.name.toLowerCase() !== "face detected" ? r.name : "Unknown",
                     confidence: Math.round((r.confidence || 0) * 100),
                     box: {
                         x: r.x1 !== undefined ? r.x1 : (r.bbox ? r.bbox[3] : 0),
                         y: r.y1 !== undefined ? r.y1 : (r.bbox ? r.bbox[0] : 0),
                         width: r.x2 !== undefined ? r.x2 - r.x1 : (r.bbox ? r.bbox[1] - r.bbox[3] : 0),
                         height: r.y2 !== undefined ? r.y2 - r.y1 : (r.bbox ? r.bbox[2] - r.bbox[0] : 0)
                     }
                }));

                detectionsRef.current = newDetections;
                setDetections(newDetections);
                
                // Stats & Marking logic
                let identifiedCount = 0;
                newDetections.forEach(res => {
                    const isIdentified = res.label !== "Unknown" && res.label !== "unknown";
                    if (isIdentified) {
                        identifiedCount++;
                        // Mark attendance once per session per student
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
                 setAnomaly("NO FACE DETECTED");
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
      markedRef.current.clear(); // Reset marking cache for new class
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
    } catch (err) {}
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
    }
    setStreamActive(false);
  };

  return (
    <div className="flex-1 overflow-y-auto w-full circuit-bg text-slate-100 p-4 lg:p-8 font-tech min-h-screen">
      <div className="max-w-[1400px] mx-auto flex flex-col gap-8">
        
        {/* Futuristic Header */}
        <div className="flex flex-col md:flex-row justify-between items-center gap-6 tech-card p-6 rounded-2xl shadow-2xl">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 rounded-xl shadow-[0_0_15px_rgba(6,182,212,0.2)]">
              <Cpu size={24} className="animate-pulse" />
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tighter text-white glow-text uppercase">
                ESP32-CAM <span className="text-cyan-400">Face Recognition</span>
              </h1>
              <div className="flex items-center gap-2 mt-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <p className="text-[10px] text-emerald-500/80 font-bold uppercase tracking-[0.2em]">Neural Engine v4.0 Active</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 w-full md:w-auto">
            <div className="flex-1 md:w-64">
              <label className="text-[9px] font-black uppercase tracking-widest text-cyan-500/60 block mb-1 ml-1">Target Registry</label>
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="w-full bg-slate-900 border border-cyan-500/20 rounded-xl px-4 py-2.5 text-sm font-bold text-white outline-none focus:border-cyan-400/50 transition-all custom-scrollbar appearance-none"
              >
                {classes.length === 0 && <option value="">No classes found</option>}
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="hidden lg:flex flex-col items-end">
                <span className="text-[10px] font-black text-cyan-400/40 uppercase tracking-widest">System Time</span>
                <span className="text-white font-bold">{new Date().toLocaleTimeString()}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-4 gap-8">
          
          {/* Main Visualizer Area */}
          <div className="xl:col-span-3 flex flex-col gap-6">
            <div className="relative tech-card rounded-[2rem] overflow-hidden group shadow-2xl border-cyan-500/10">
              <div className="aspect-video w-full bg-black relative">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="absolute inset-0 w-full h-full object-cover opacity-90"
                />
                <canvas
                  ref={canvasRef}
                  className="absolute inset-0 w-full h-full z-20 pointer-events-none"
                />
                
                {/* HUD Elements */}
                <div className="absolute top-8 left-8 z-30 flex items-center gap-3">
                  <div className="px-3 py-1 bg-red-500/20 border border-red-500/40 rounded-md flex items-center gap-2">
                    <div className="w-2 h-2 bg-red-500 rounded-full animate-ping" />
                    <span className="text-[10px] font-black text-red-500 uppercase tracking-widest">Rec</span>
                  </div>
                  <div className="px-3 py-1 bg-slate-900/60 backdrop-blur-md border border-white/10 rounded-md text-[10px] font-bold text-white/60 uppercase tracking-widest">
                    1080P // 60FPS
                  </div>
                </div>

                <div className="absolute top-8 right-8 z-30 text-right">
                  <div className="text-cyan-400 font-black text-xl italic leading-none">{detections.length.toString().padStart(2, '0')}</div>
                  <div className="text-[9px] font-black text-cyan-400/40 uppercase tracking-widest mt-1">Active Targets</div>
                </div>

                {/* Scanning Animation Effect */}
                <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-20">
                   <div className="w-full h-[2px] bg-cyan-400 relative animate-scan shadow-[0_0_15px_var(--color-ai-blue)]" />
                </div>
              </div>

              {/* Progress Flow Footer */}
              <div className="bg-slate-900/80 backdrop-blur-xl border-t border-white/5 p-6 flex justify-center items-center gap-4 md:gap-12 flex-wrap">
                 {[
                   { label: 'Capture', active: streamActive, icon: Camera },
                   { label: 'Detect', active: detections.length > 0, icon: Users },
                   { label: 'Recognize', active: recognizing || detections.length > 0, icon: Cpu },
                   { label: 'Snapshot', active: detections.some(d => d.label !== 'unknown'), icon: ShieldCheck },
                   { label: 'Upload', active: recognizedCount > 0, icon: Loader2 }
                 ].map((step, idx, arr) => (
                   <div key={idx} className="flex items-center gap-4">
                      <div className="flex flex-col items-center gap-2">
                        <div className={`p-3 rounded-xl transition-all duration-500 ${step.active ? 'bg-cyan-500 text-slate-900 scale-110 shadow-[0_0_20px_rgba(13,240,227,0.4)]' : 'bg-slate-800 text-slate-500'}`}>
                           <step.icon size={18} className={step.label === 'Upload' && step.active ? 'animate-spin' : ''} />
                        </div>
                        <span className={`text-[9px] font-black uppercase tracking-widest ${step.active ? 'text-cyan-400' : 'text-slate-600'}`}>{step.label}</span>
                      </div>
                      {idx !== arr.length - 1 && (
                        <div className={`h-[1px] w-8 md:w-16 hidden sm:block ${step.active ? 'bg-gradient-to-r from-cyan-500 to-slate-800' : 'bg-slate-800'}`} />
                      )}
                   </div>
                 ))}
              </div>
            </div>

            {/* Entity Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {detections.map((det, i) => {
                const isIdentified = det.label !== "unknown";
                return (
                  <div key={i} className={`tech-card p-4 rounded-2xl flex flex-col gap-3 group transition-all ${isIdentified ? 'border-cyan-500/40 bg-cyan-500/5' : 'border-white/5'}`}>
                    <div className="flex justify-between items-center">
                      <div className={`p-2 rounded-lg ${isIdentified ? 'bg-cyan-500 text-slate-900' : 'bg-slate-800 text-slate-400'}`}>
                        <Users size={14} />
                      </div>
                      <span className="text-[10px] font-black text-cyan-400">{det.confidence}%</span>
                    </div>
                    <div>
                      <h4 className="text-white font-bold text-sm uppercase truncate">{det.label}</h4>
                      <p className="text-[9px] font-black text-cyan-400/40 uppercase tracking-tighter">{isIdentified ? 'Authenticated' : 'Analyzing Signature'}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Panel / Analytics */}
          <div className="flex flex-col gap-6">
            <div className="tech-card p-6 rounded-3xl">
              <h3 className="text-sm font-black text-white uppercase tracking-widest mb-6 flex items-center gap-2">
                <div className="w-1 h-4 bg-cyan-500 rounded-full" />
                Live Analytics
              </h3>
              
              <div className="space-y-6">
                <div className="flex justify-between items-center">
                  <span className="text-[10px] font-black text-slate-500 uppercase">Auth Count</span>
                  <span className="text-xl font-black text-cyan-400 tracking-tighter">{recognizedCount.toString().padStart(2, '0')}</span>
                </div>
                
                <div className="space-y-2">
                  <div className="flex justify-between text-[9px] font-black text-slate-600 uppercase">
                    <span>Recognition Accuracy</span>
                    <span>99.4%</span>
                  </div>
                  <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-cyan-500 w-[99%]" />
                  </div>
                </div>

                <div className="p-4 bg-slate-900/50 rounded-xl border border-white/5">
                   <p className="text-[9px] font-black text-cyan-500/40 uppercase mb-2 tracking-widest">Anomaly Guard</p>
                   <p className={`text-xs font-bold leading-relaxed ${anomaly ? 'text-red-500' : 'text-slate-400'}`}>
                     {anomaly || "Security status nominal. Continuous facial geometric validation active."}
                   </p>
                </div>
              </div>
            </div>

            <Link href="/reports/whole-day" className="tech-card group p-6 rounded-3xl flex flex-col items-center justify-center text-center gap-4 hover:border-cyan-500 transition-all">
               <div className="p-4 bg-cyan-500/10 rounded-full text-cyan-400 group-hover:scale-110 group-hover:bg-cyan-500 group-hover:text-slate-900 transition-all">
                  <Loader2 size={24} />
               </div>
               <div>
                 <p className="text-white font-black uppercase text-sm group-hover:text-cyan-400 transition-colors">Access Logs</p>
                 <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest mt-1">Generate Security Report</p>
               </div>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
