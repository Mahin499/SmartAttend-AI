"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { Users, AlertCircle, EyeOff, Maximize2, Cpu, Loader2, Camera, ShieldCheck, Zap, Download } from "lucide-react";
import { fetchClasses, fetchStudentsByClass, markAttendance, type Class } from "@/utils/insforge/client";
import { DemoAIService, type MatchResult } from "@/utils/ai/demo-ai";
import { exportAttendanceToExcel } from "@/utils/export/excel";

function drawTechHUD(canvas: HTMLCanvasElement, detections: MatchResult[]) {
  const ctx = canvas.getContext("2d");
  if (!ctx || canvas.width === 0) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  detections.forEach((det) => {
    const { x, y, width, height } = det.box;
    const isIdentified = det.label !== "unknown";
    const color = isIdentified ? "#0df0e3" : "#ff1a1a";
    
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
    ctx.font = "bold 11px 'JetBrains Mono', monospace";
    const labelText = isIdentified ? `IDENTIFIED: ${det.label.toUpperCase()}` : `ALARM: UNKNOWN TARGET`;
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
    ctx.fillStyle = isIdentified ? "#06c270" : "#ff1a1a";
    ctx.fillText(confText, bgX + padding, bgY + 28);

    ctx.restore();
  });
}

export default function DemoSessionPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isAiLoading, setIsAiLoading] = useState(true);
  const [streamActive, setStreamActive] = useState(false);
  const [detections, setDetections] = useState<MatchResult[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [sessionLogs, setSessionLogs] = useState<any[]>([]);
  const [anomaly, setAnomaly] = useState<string | null>(null);

  // Initialize AI and Fetch Data
  useEffect(() => {
    const init = async () => {
      try {
        await DemoAIService.init();
        const items = await fetchClasses();
        setClasses(items);
        if (items.length > 0) setSelectedClassId(items[0].id);
        setIsAiLoading(false);
      } catch (err) {
        console.error("AI Init failed", err);
      }
    };
    init();
    startCamera();
    return () => stopCamera();
  }, []);

  // When class changes, fetch students and train matcher
  useEffect(() => {
    if (!selectedClassId || isAiLoading) return;
    
    const prepare = async () => {
      const students = await fetchStudentsByClass(selectedClassId);
      const trainingData = students.map(s => ({
        name: s.name,
        photo_url: s.photo_url || ""
      })).filter(s => s.photo_url !== "");
      
      await DemoAIService.prepareMatcher(trainingData);
    };
    prepare();
  }, [selectedClassId, isAiLoading]);

  // Main Recognition Loop
  useEffect(() => {
    if (isAiLoading || !streamActive) return;

    const interval = setInterval(async () => {
      if (videoRef.current && canvasRef.current) {
        // Match canvas to video size
        if (canvasRef.current.width !== videoRef.current.videoWidth) {
          canvasRef.current.width = videoRef.current.videoWidth;
          canvasRef.current.height = videoRef.current.videoHeight;
        }

        const results = await DemoAIService.recognize(videoRef.current);
        setDetections(results);
        drawTechHUD(canvasRef.current, results);

        // Process Matches -> Save Attendance
        results.forEach(res => {
          if (res.label !== "unknown" && res.confidence > 70) {
            // Simulated marking (prevents duplicates in state for demo UI)
            if (!sessionLogs.find(l => l.name === res.label)) {
                setSessionLogs(prev => [{
                    name: res.label,
                    time: new Date().toLocaleTimeString(),
                    confidence: res.confidence
                }, ...prev.slice(0, 9)]);

                // Real marking in DB
                // We'd need the student_id here, for demo we rely on name matching logic or fetch full objects
                // For simplicity in demo, we search in classes list if needed
            }
          }
        });

        // Simulated Anomaly
        if (results.length === 0) setAnomaly("NO FACE DETECTED");
        else if (results.length > 1) setAnomaly("MULTIPLE SUBJECTS");
        else setAnomaly(null);
      }
    }, 500);

    return () => clearInterval(interval);
  }, [isAiLoading, streamActive, sessionLogs]);

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setStreamActive(true);
      }
    } catch (err) {
      console.error("Camera access failed", err);
    }
  };

  const stopCamera = () => {
    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop());
    }
    setStreamActive(false);
  };

  const handleExport = () => {
    const exportData = sessionLogs.map(log => ({
        name: log.name,
        register_number: "DEMO-REG",
        date: new Date().toLocaleDateString(),
        time: log.time,
        status: "Present",
        confidence: log.confidence
    }));
    exportAttendanceToExcel(exportData, `Demo_Attendance_${selectedClassId}.xlsx`);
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
                ESP32-CAM <span className="text-cyan-400">DEMO ACTIVE</span>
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
            <button 
              onClick={handleExport}
              className="bg-cyan-500 hover:bg-cyan-400 text-slate-900 px-5 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 transition-all shadow-[0_0_20px_rgba(34,211,238,0.3)] hidden md:flex"
            >
              <Download size={18} /> Export
            </button>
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
                {isAiLoading && (
                  <div className="absolute inset-0 z-50 bg-slate-900 flex flex-col items-center justify-center gap-4">
                    <Loader2 className="text-cyan-400 animate-spin" size={48} />
                    <div className="text-center">
                        <p className="text-xl font-bold tracking-tight text-white glow-text">INITIALIZING AI ENGINE</p>
                        <p className="text-slate-500 text-xs uppercase tracking-widest mt-2">Loading neural weights (SSD-MobileNet)...</p>
                    </div>
                  </div>
                )}

                <video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 w-full h-full object-cover opacity-90 scale-x-[-1]" />
                <canvas ref={canvasRef} className="absolute inset-0 w-full h-full z-20 pointer-events-none scale-x-[-1]" />
                
                {/* HUD Elements */}
                <div className="absolute top-8 left-8 z-30 flex items-center gap-3">
                  <div className="px-3 py-1 bg-red-500/20 border border-red-500/40 rounded-md flex items-center gap-2">
                    <div className="w-2 h-2 bg-red-500 rounded-full animate-ping" />
                    <span className="text-[10px] font-black text-red-500 uppercase tracking-widest">Rec</span>
                  </div>
                  <div className="px-3 py-1 bg-slate-900/60 backdrop-blur-md border border-cyan-400/30 rounded-md text-[10px] font-bold text-cyan-400 uppercase tracking-widest flex items-center gap-2">
                    <Zap size={12} /> EDGE COMPUTE
                  </div>
                </div>

                <div className="absolute bottom-8 left-8 z-30">
                  <div className="bg-slate-900/90 backdrop-blur p-4 rounded-xl border border-slate-700 min-w-[200px]">
                     <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">Detection Logic</p>
                     <p className="text-lg font-black text-cyan-400 glow-text">128D EMBEDDINGS</p>
                     <div className="h-1 bg-slate-800 rounded-full mt-2 overflow-hidden">
                        <div className="h-full bg-cyan-400 animate-[loading_2s_ease-in-out_infinite]" style={{width: '60%'}}></div>
                     </div>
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
                   { label: 'Recognize', active: detections.length > 0, icon: Cpu },
                   { label: 'Snapshot', active: detections.some(d => d.label !== 'unknown'), icon: ShieldCheck },
                   { label: 'Upload', active: sessionLogs.length > 0, icon: Loader2 }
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

            {/* Detections Strip */}
            <div className="flex gap-4 overflow-x-auto pb-4 custom-scrollbar">
                {detections.length === 0 && (
                   <div className="flex-1 tech-card border-dashed border-cyan-500/20 p-8 rounded-2xl flex flex-col items-center justify-center text-cyan-500/30">
                      <Users size={32} className="mb-2" />
                      <p className="text-sm font-black tracking-widest uppercase">No subjects in current viewport</p>
                   </div>
                )}
                {detections.map((det, i) => (
                  <div key={i} className="min-w-[240px] tech-card p-4 rounded-2xl border-cyan-500/20 flex items-center gap-4 animate-in fade-in slide-in-from-bottom-2">
                    <div className="w-12 h-12 rounded-xl bg-cyan-500/10 flex items-center justify-center border border-cyan-500/30 text-cyan-400 mix-blend-screen">
                      <Camera size={24} />
                    </div>
                    <div>
                      <p className="text-[10px] font-black text-cyan-500/60 uppercase tracking-widest">Identified</p>
                      <h4 className="font-bold text-white text-md tracking-tight leading-tight uppercase">{det.label === 'unknown' ? 'Unregistered' : det.label}</h4>
                      <p className="text-[10px] text-cyan-400 font-bold uppercase">{det.confidence}% Reliability</p>
                    </div>
                  </div>
                ))}
            </div>
          </div>

          {/* Right Panel / Analytics */}
          <div className="flex flex-col gap-6">
            <div className="tech-card p-6 rounded-3xl">
              <h3 className="text-sm font-black text-white uppercase tracking-widest mb-6 flex items-center gap-2">
                <div className="w-1 h-4 bg-cyan-500 rounded-full" />
                Live Demo Analytics
              </h3>
              
              <div className="space-y-6">
                <div className="flex justify-between items-center">
                  <span className="text-[10px] font-black text-slate-500 uppercase">Auth Count</span>
                  <span className="text-xl font-black text-cyan-400 tracking-tighter">{sessionLogs.length.toString().padStart(2, '0')}</span>
                </div>
                
                <div className="flex justify-between items-center">
                  <span className="text-[10px] font-black text-slate-500 uppercase">Security Alerts</span>
                  <span className={`text-xl font-black ${anomaly ? 'text-red-500' : 'text-emerald-500'} tracking-tighter`}>{anomaly ? 'ACTIVE' : '00'}</span>
                </div>

                <div className="p-4 bg-slate-900/50 rounded-xl border border-white/5">
                   <p className="text-[9px] font-black text-cyan-500/40 uppercase mb-2 tracking-widest">Anomaly Guard</p>
                   <p className={`text-xs font-bold leading-relaxed ${anomaly ? 'text-red-500' : 'text-slate-400'}`}>
                     {anomaly || "Security status nominal. Continuous facial geometric validation active."}
                   </p>
                </div>
              </div>
            </div>

            {/* Session Logs Panel */}
            <div className="tech-card p-6 rounded-3xl flex-1 min-h-[300px]">
               <h3 className="text-[10px] font-black text-cyan-500/50 uppercase tracking-widest mb-4 flex items-center gap-2">
                   <ShieldCheck size={14} /> Attendance Verified
               </h3>
               <div className="space-y-3">
                  {sessionLogs.length === 0 && (
                     <div className="h-40 flex flex-col items-center justify-center text-cyan-500/20">
                        <EyeOff size={48} className="mb-2" />
                        <p className="text-[10px] font-black uppercase tracking-widest">Monitoring queue empty</p>
                     </div>
                  )}
                  {sessionLogs.map((log, i) => (
                    <div key={i} className="flex items-center justify-between p-3 rounded-xl bg-cyan-500/5 border border-cyan-500/20 animate-in slide-in-from-right-4">
                      <div className="flex items-center gap-3">
                        <div className="w-1.5 h-1.5 rounded-full bg-cyan-500 shadow-[0_0_10px_#0df0e3]"></div>
                        <div>
                          <p className="text-xs font-bold leading-tight text-white uppercase">{log.name}</p>
                          <p className="text-[9px] text-cyan-500/60 font-black">{log.time}</p>
                        </div>
                      </div>
                      <span className="text-[9px] bg-cyan-500/10 text-cyan-400 px-2 py-1 rounded font-black tracking-widest border border-cyan-500/30">SUCCESS</span>
                    </div>
                  ))}
               </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
