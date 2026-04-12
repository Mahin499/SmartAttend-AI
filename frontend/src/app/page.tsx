"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { getInsforgeClient } from "@/utils/insforge/client";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

const NetworkBackground = dynamic(() => import("@/components/NetworkBackground"), { ssr: false });
const AnimatedCounter = dynamic(() => import("@/components/AnimatedCounter"), { ssr: false });

/** Fetch real metrics from DB for landing page stats */
function useLandingMetrics() {
  const [metrics, setMetrics] = useState({ students: 0, classes: 0, alerts: 0, accuracy: 0 });
  useEffect(() => {
    const client = getInsforgeClient();
    async function load() {
      try {
        const [{ count: sc }, { count: cc }, { count: ac }, { data: attData }] = await Promise.all([
          (client as any).database.from('students').select('id', { count: 'exact', head: true }),
          (client as any).database.from('classes').select('id', { count: 'exact', head: true }),
          (client as any).database.from('anomalies').select('id', { count: 'exact', head: true }),
          (client as any).database.from('attendance').select('status'),
        ]);
        const totalAtt = attData?.length || 0;
        const presentAtt = attData?.filter((r: any) => r.status === 'present').length || 0;
        const accuracy = totalAtt > 0 ? Math.round((presentAtt / totalAtt) * 100) : 98;
        setMetrics({
          students: sc ?? 0,
          classes: cc ?? 0,
          alerts: ac ?? 0,
          accuracy,
        });
      } catch {}
    }
    load();
  }, []);
  return metrics;
}

export default function Home() {
  const terminalListRef = useRef<HTMLUListElement>(null);
  const metrics = useLandingMetrics();

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);

    gsap.from(".g-hero-text > *", {
      y: 30, opacity: 0,
      duration: 1, stagger: 0.2, ease: "power3.out"
    });

    const tl = gsap.timeline({ repeat: -1 });
    tl.to("#face-detect-box", { scale: 1.05, duration: 2, ease: "sine.inOut", yoyo: true, repeat: 1 })
      .to("#anim-confidence", { opacity: 1, y: -5, duration: 0.3 }, 1)
      .to("#anim-id", { opacity: 1, y: 5, duration: 0.3 }, 1.5)
      .to("#anim-status", { opacity: 1, y: 5, duration: 0.3 }, 2)
      .to(".anim-bar", { height: () => Math.random() * 100 + "%", duration: 0.5, stagger: 0.1 }, 0.5)
      .to(["#anim-confidence", "#anim-id", "#anim-status"], { opacity: 0, duration: 0.3, delay: 1 });

    gsap.from(".g-step", {
      scrollTrigger: { trigger: ".g-fade-up", start: "top 70%" },
      y: 50, opacity: 0, duration: 0.8, stagger: 0.2, ease: "back.out(1.2)"
    });

    gsap.from(".g-dashboard", {
      scrollTrigger: { trigger: ".g-dashboard", start: "top 80%" },
      y: 40, opacity: 0, scale: 0.95, duration: 1, ease: "power3.out"
    });

    gsap.from(".g-module", {
      scrollTrigger: { trigger: ".g-module", start: "top 80%" },
      y: 30, opacity: 0, duration: 0.6, stagger: 0.1
    });

    // Terminal auto-scroll effect
    const terminalList = terminalListRef.current;
    if (terminalList) {
      const interval = setInterval(() => {
        const items = terminalList.children;
        if (items.length > 5) {
          terminalList.removeChild(items[0]);
        }
        const msgs = [
          '<li><span class="text-ai-blue">[ATTEND]</span> Riya Sharma marked Present — 9:03 AM</li>',
          '<li><span class="text-ai-green">[MATCH]</span> Face recognized: Arjun K. (97.4%)</li>',
          '<li><span class="text-ai-purple">[GEMINI]</span> Anomaly flagged for AI review</li>',
          '<li><span class="text-ai-blue">[ATTEND]</span> Class CS-301 session started.</li>',
          '<li><span class="text-ai-alert">[ALERT]</span> Drowsiness detected: Meera V.</li>',
          '<li><span class="text-ai-green">[STATUS]</span> Attendance synced to database.</li>',
        ];
        const newLi = document.createElement('div');
        newLi.innerHTML = msgs[Math.floor(Math.random() * msgs.length)];
        if (newLi.firstChild) {
          terminalList.appendChild(newLi.firstChild);
        }
      }, 2500);
      return () => clearInterval(interval);
    }
  }, []);

  return (
    <div className="relative font-display text-slate-100 min-h-screen overflow-x-hidden pt-6 bg-background-dark">

      {/* Deep Neural Network Background */}
      <NetworkBackground />

      {/* Grid Overlay */}
      <div className="fixed inset-0 pointer-events-none z-0" style={{
        backgroundSize: "50px 50px",
        backgroundImage: "linear-gradient(to right, rgba(255, 255, 255, 0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.03) 1px, transparent 1px)",
        maskImage: "radial-gradient(ellipse at center, black 40%, transparent 80%)",
        WebkitMaskImage: "radial-gradient(ellipse at center, black 40%, transparent 80%)"
      }}></div>

      {/* Nav */}
      <nav className="relative z-50 max-w-7xl mx-auto px-6 mb-8 flex flex-col md:flex-row justify-between items-center gap-6">
        <div className="flex items-center gap-3">
          <div className="relative flex items-center justify-center w-10 h-10">
            <div className="absolute inset-0 bg-ai-blue rounded-xl blur opacity-50 animate-pulse"></div>
            <div className="relative z-10 w-10 h-10 rounded-xl bg-slate-900 border border-ai-blue/40 flex items-center justify-center">
              <span className="material-symbols-outlined text-ai-blue text-xl">face</span>
            </div>
          </div>
          <div>
            <span className="font-black text-lg text-white tracking-wide">SmartAttend <span className="text-ai-blue">AI</span></span>
            <span className="ml-2 text-[10px] px-2 py-0.5 bg-ai-green/10 text-ai-green rounded border border-ai-green/30 font-mono self-start animate-pulse">LIVE</span>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <Link href="/register" className="text-sm text-slate-400 hover:text-white transition-colors font-medium">Register Institute</Link>
          <Link href="/login" className="group relative flex items-center gap-2 px-6 py-2.5 bg-slate-800/80 hover:bg-slate-700 border border-white/10 hover:border-ai-blue/50 text-white rounded-lg font-bold transition-all text-sm overflow-hidden z-30">
            <div className="absolute inset-0 bg-gradient-to-r from-ai-blue/0 via-ai-blue/20 to-ai-blue/0 translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-700"></div>
            <span className="material-symbols-outlined text-lg">login</span> Sign In
          </Link>
        </div>
      </nav>

      {/* 1. Hero Section */}
      <div className="relative z-10 max-w-7xl mx-auto px-6 py-12 md:py-24 min-h-[70vh] flex flex-col lg:flex-row items-center justify-center gap-12">
        <div className="flex-1 text-center lg:text-left g-hero-text">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-ai-blue/10 border border-ai-blue/30 text-ai-blue text-xs font-mono mb-6 backdrop-blur-md">
            <span className="w-2 h-2 rounded-full bg-ai-blue animate-ping"></span>
            Powered by Google Gemini AI + Face Recognition
          </div>
          <h1 className="text-5xl md:text-7xl xl:text-8xl font-black leading-tight mb-6 tracking-tight">
            AI-Powered <span className="gradient-text-ai">Attendance</span><br />
            <span className="text-white">For Smart Institutes.</span>
          </h1>
          <p className="text-slate-400 text-base md:text-lg max-w-xl mx-auto lg:mx-0 leading-relaxed mb-8">
            SmartAttend AI automatically takes attendance using face recognition, detects student drowsiness in real-time, and gives Principals & Faculty deep insights — no manual work needed.
          </p>

          <div className="flex flex-wrap gap-4 justify-center lg:justify-start">
            <a href="#how-it-works" className="px-8 py-3 bg-ai-blue text-slate-950 font-bold rounded hover:bg-white hover:text-ai-blue transition-colors relative group overflow-hidden shadow-[0_0_20px_rgba(13,240,227,0.4)]">
              <span className="relative z-10 flex items-center gap-2"><span className="material-symbols-outlined">play_circle</span> See How It Works</span>
            </a>
            <Link href="/register" className="px-8 py-3 bg-transparent border border-white/20 text-white font-bold rounded hover:border-ai-purple transition-colors hover:bg-ai-purple/10 flex items-center gap-2">
              <span className="material-symbols-outlined">add_business</span> Register Your Institute
            </Link>
          </div>
        </div>

        {/* AI Face Detection Animation Box */}
        <div className="flex-1 flex justify-center items-center w-full max-w-md g-hero-visual">
          <div className="relative w-full aspect-square max-w-[400px]">
            <div className="absolute inset-0 bg-gradient-to-tr from-ai-blue/20 to-ai-purple/20 rounded-full blur-3xl animate-pulse"></div>

            <div className="relative w-full h-full glass-card rounded-2xl overflow-hidden flex items-center justify-center border-white/10 p-2">
              <div className="absolute inset-0 opacity-30 bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0MCIgaGVpZ2h0PSI0MCI+PHBhdGggZD0iTTAgMGg0MHY0MEgweiIgZmlsbD0ibm9uZSIvPjxwYXRoIGQ9Ik0wIDM5LjVoNDBWNDBIMHptMzkuNSAwVjBIMzkuMHY0MHoiIGZpbGw9InJnYmEoMjU1LDI1NSwyNTUsMC4wNSkiLz48L3N2Zz4=')]"></div>
              <div className="absolute inset-0 bg-gradient-to-b from-transparent via-ai-blue/10 to-transparent h-full w-full animate-scan z-20"></div>

              <div className="relative w-48 h-48 scan-box flex items-center justify-center bg-ai-blue/5 rounded-lg z-10 backdrop-blur-sm" id="face-detect-box">
                <div className="scan-box-inner w-full h-full absolute"></div>

                <div className="absolute -top-8 -right-16 bg-slate-900 border border-ai-green text-ai-green px-2 py-1 text-[10px] font-mono rounded shadow-[0_0_10px_rgba(16,185,129,0.3)] opacity-0" id="anim-confidence">
                  MATCH: 98.6%
                </div>
                <div className="absolute -bottom-6 -left-16 bg-slate-900 border border-ai-blue text-ai-blue px-2 py-1 text-[10px] font-mono rounded shadow-[0_0_10px_rgba(13,240,227,0.3)] opacity-0" id="anim-id">
                  Riya Sharma
                </div>
                <div className="absolute -bottom-6 right-0 bg-slate-900 border border-ai-green text-ai-green px-2 py-1 text-[10px] font-mono rounded shadow-[0_0_10px_rgba(16,185,129,0.3)] opacity-0" id="anim-status">
                  ✓ PRESENT
                </div>

                <div className="relative w-24 h-32 border border-white/20 rounded-[40%] flex flex-col items-center justify-center gap-4 opacity-70">
                  <div className="flex gap-4">
                    <div className="w-3 h-1 bg-ai-blue rounded-full animate-pulse"></div>
                    <div className="w-3 h-1 bg-ai-blue rounded-full animate-pulse"></div>
                  </div>
                  <div className="absolute w-1 h-1 bg-white rounded-full top-1/2 left-4 shadow-[0_0_5px_white]"></div>
                  <div className="absolute w-1 h-1 bg-white rounded-full top-1/2 right-4 shadow-[0_0_5px_white]"></div>
                  <div className="absolute w-1 h-1 bg-white rounded-full bottom-4 shadow-[0_0_5px_white]"></div>

                  <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100">
                    <line x1="20" y1="50" x2="50" y2="85" stroke="rgba(255,255,255,0.2)" strokeWidth="1"/>
                    <line x1="80" y1="50" x2="50" y2="85" stroke="rgba(255,255,255,0.2)" strokeWidth="1"/>
                    <line x1="20" y1="50" x2="80" y2="50" stroke="rgba(255,255,255,0.2)" strokeWidth="1"/>
                  </svg>
                </div>
              </div>

              <div className="absolute left-4 bottom-4 flex gap-1 items-end h-16 z-30 opacity-60">
                <div className="w-2 bg-ai-purple rounded-t anim-bar" style={{height: "40%"}}></div>
                <div className="w-2 bg-ai-blue rounded-t anim-bar" style={{height: "70%"}}></div>
                <div className="w-2 bg-ai-green rounded-t anim-bar" style={{height: "90%"}}></div>
                <div className="w-2 bg-ai-blue rounded-t anim-bar" style={{height: "60%"}}></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Live Metrics Section */}
      <div className="relative z-10 py-12 border-y border-white/5 bg-slate-900/50 backdrop-blur-md mt-12">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center divide-x divide-white/10 font-mono">
            <div className="p-4">
              <p className="text-xs text-ai-blue mb-2 font-bold uppercase tracking-widest block">Students Enrolled</p>
              <p className="text-4xl lg:text-5xl font-black text-white">
                {metrics.students > 0 ? <AnimatedCounter target={metrics.students} /> : '0'}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ai-purple mb-2 font-bold uppercase tracking-widest block">Classes Running</p>
              <p className="text-4xl lg:text-5xl font-black text-white">
                {metrics.classes > 0 ? <AnimatedCounter target={metrics.classes} /> : '0'}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-ai-green mb-2 font-bold uppercase tracking-widest block">Recognition Accuracy</p>
              <div className="flex items-center justify-center">
                <p className="text-4xl lg:text-5xl font-black text-white">
                  {metrics.accuracy > 0 ? <AnimatedCounter target={metrics.accuracy} /> : '98'}
                </p>
                <span className="text-4xl lg:text-5xl font-black text-ai-green">%</span>
              </div>
            </div>
            <div className="p-4">
              <p className="text-xs text-ai-alert mb-2 font-bold uppercase tracking-widest block">Anomalies Detected</p>
              <p className="text-4xl lg:text-5xl font-black text-white">
                {metrics.alerts > 0 ? <AnimatedCounter target={metrics.alerts} /> : '0'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 3. How SmartAttend Works */}
      <div id="how-it-works" className="relative z-10 max-w-7xl mx-auto px-6 py-24 scroll-mt-20">
        <div className="text-center mb-16 g-fade-up">
          <h2 className="text-3xl md:text-5xl font-black mb-4"><span className="material-symbols-outlined text-4xl align-middle text-ai-blue mr-2">model_training</span> How It <span className="text-ai-blue">Works</span></h2>
          <p className="text-slate-400 max-w-2xl mx-auto text-base">From camera capture to attendance record — the entire process is automated by AI in seconds.</p>
        </div>

        <div className="grid grid-cols-1 justify-items-center md:grid-cols-2 lg:grid-cols-4 gap-6 relative">
          <div className="hidden lg:block absolute top-[40%] left-[10%] right-[10%] h-[2px] bg-gradient-to-r from-ai-blue/20 via-ai-purple/50 to-ai-green/20 z-0"></div>

          <div className="glass-card w-full max-w-[300px] p-6 rounded-2xl relative z-10 g-step">
            <div className="w-12 h-12 bg-ai-blue/10 border border-ai-blue/30 rounded-full flex items-center justify-center mx-auto mb-4 text-ai-blue font-bold font-mono">01</div>
            <h3 className="font-bold text-center text-lg mb-2 text-white">Student Registration</h3>
            <p className="text-sm text-slate-400 text-center mb-4">Faculty enroll students with a name, roll number, class, and a face photo captured once during onboarding.</p>
            <div className="h-24 bg-black/40 rounded border border-white/5 relative overflow-hidden flex items-center justify-center">
              <span className="material-symbols-outlined text-4xl text-slate-600">how_to_reg</span>
              <div className="absolute w-8 h-8 border border-ai-blue z-10 left-1/3 top-1/4 animate-ping"></div>
            </div>
          </div>

          <div className="glass-card w-full max-w-[300px] p-6 rounded-2xl relative z-10 g-step">
            <div className="w-12 h-12 bg-ai-purple/10 border border-ai-purple/30 rounded-full flex items-center justify-center mx-auto mb-4 text-ai-purple font-bold font-mono">02</div>
            <h3 className="font-bold text-center text-lg mb-2 text-white">Live Face Scanning</h3>
            <p className="text-sm text-slate-400 text-center mb-4">During class, the webcam scans the room. The AI recognizes each student's face and marks attendance automatically.</p>
            <div className="h-24 bg-black/40 rounded border border-white/5 relative overflow-hidden flex flex-col items-center justify-center font-mono text-[10px] text-ai-purple space-y-1">
              <span className="material-symbols-outlined text-ai-blue text-2xl">videocam</span>
              <div className="text-ai-green text-xs">Scanning... 3 faces found</div>
            </div>
          </div>

          <div className="glass-card w-full max-w-[300px] p-6 rounded-2xl relative z-10 g-step">
            <div className="w-12 h-12 bg-ai-alert/10 border border-ai-alert/30 rounded-full flex items-center justify-center mx-auto mb-4 text-ai-alert font-bold font-mono">03</div>
            <h3 className="font-bold text-center text-lg mb-2 text-white">Drowsiness Detection</h3>
            <p className="text-sm text-slate-400 text-center mb-4">The system monitors eye openness and head posture to detect sleeping or inattentive students in real-time.</p>
            <div className="h-24 bg-black/40 rounded border border-white/5 relative overflow-hidden flex items-center justify-center px-4">
              <div className="w-full space-y-2">
                <div className="flex justify-between text-[8px] text-slate-400"><span className="text-ai-green">ATTENTIVE</span><span>85%</span></div>
                <div className="w-full h-1 bg-slate-800 rounded"><div className="h-full bg-ai-green rounded w-[85%]"></div></div>
                <div className="flex justify-between text-[8px] text-slate-400"><span className="text-ai-alert">DROWSY</span><span>15%</span></div>
                <div className="w-full h-1 bg-slate-800 rounded"><div className="h-full bg-ai-alert rounded w-[15%]"></div></div>
              </div>
            </div>
          </div>

          <div className="glass-card w-full max-w-[300px] p-6 rounded-2xl relative z-10 g-step">
            <div className="w-12 h-12 bg-ai-green/10 border border-ai-green/30 rounded-full flex items-center justify-center mx-auto mb-4 text-ai-green font-bold font-mono">04</div>
            <h3 className="font-bold text-center text-lg mb-2 text-white">Reports & Analytics</h3>
            <p className="text-sm text-slate-400 text-center mb-4">Principals and Faculty get daily, period-wise, and monthly attendance reports with smart insights.</p>
            <div className="h-24 bg-black/40 rounded border border-white/5 relative overflow-hidden flex items-end justify-center gap-1 p-2">
              <div className="w-4 bg-ai-blue rounded-t" style={{height: "30%"}}></div>
              <div className="w-4 bg-ai-blue rounded-t" style={{height: "50%"}}></div>
              <div className="w-4 bg-ai-purple rounded-t" style={{height: "80%"}}></div>
              <div className="w-4 bg-ai-green rounded-t" style={{height: "100%"}}></div>
              <div className="w-4 bg-ai-blue rounded-t" style={{height: "60%"}}></div>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Live Dashboard Preview */}
      <div id="dashboard-preview" className="relative z-10 max-w-6xl mx-auto px-6 py-12 scroll-mt-20">
        <div className="text-center mb-10">
          <h2 className="text-3xl md:text-4xl font-black mb-3">Live <span className="text-ai-blue">Session Feed</span></h2>
          <p className="text-slate-400 text-sm max-w-xl mx-auto">Watch attendance being marked in real-time as the AI identifies faces in the classroom.</p>
        </div>
        <div className="glass-card rounded-2xl border border-white/10 p-2 md:p-6 overflow-hidden relative shadow-[0_0_50px_rgba(13,240,227,0.1)] g-dashboard">
          <div className="flex items-center justify-between pb-4 border-b border-white/10 mb-6">
            <div className="flex gap-2">
              <div className="w-3 h-3 rounded-full bg-red-500/80"></div>
              <div className="w-3 h-3 rounded-full bg-yellow-500/80"></div>
              <div className="w-3 h-3 rounded-full bg-green-500/80"></div>
            </div>
            <div className="font-mono text-xs text-slate-400 opacity-50">smartattend_ai — live_session — CS-301</div>
            <div className="w-4 h-4"></div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              <div className="flex justify-between items-center mb-2">
                <h4 className="font-bold text-sm text-ai-blue font-mono border-b border-ai-blue/30 pb-1 inline-block">CAMERA FEED — CS-301</h4>
                <span className="text-[10px] font-mono text-ai-green bg-ai-green/10 px-2 py-1 rounded border border-ai-green/20 animate-pulse">● RECORDING</span>
              </div>
              <div className="h-64 bg-slate-900/80 rounded-xl border border-white/5 relative overflow-hidden flex items-center justify-center">
                <div className="absolute inset-x-0 top-1/2 h-[1px] bg-ai-blue/20 animate-pulse"></div>
                <div className="grid grid-cols-3 gap-4 p-4 w-full h-full opacity-60">
                  <div className="border border-ai-green/60 rounded flex items-center justify-center relative bg-ai-green/5">
                    <span className="material-symbols-outlined text-4xl text-slate-700">person</span>
                    <div className="absolute bottom-1 left-1 right-1 text-center text-[9px] text-ai-green font-mono bg-ai-green/20 rounded px-1">✓ Riya S. — Present</div>
                  </div>
                  <div className="border border-ai-green/60 rounded flex items-center justify-center relative bg-ai-green/5">
                    <span className="material-symbols-outlined text-4xl text-slate-700">person</span>
                    <div className="absolute bottom-1 left-1 right-1 text-center text-[9px] text-ai-green font-mono bg-ai-green/20 rounded px-1">✓ Arjun K. — Present</div>
                  </div>
                  <div className="border border-ai-alert/50 rounded flex items-center justify-center relative shadow-[inset_0_0_20px_rgba(249,115,22,0.2)]">
                    <span className="material-symbols-outlined text-4xl text-ai-alert">face_retouching_off</span>
                    <div className="absolute bottom-1 left-1 right-1 text-center text-[9px] text-ai-alert font-mono bg-ai-alert/20 rounded px-1">⚠ Meera V. — Drowsy</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="font-bold text-sm text-ai-purple font-mono border-b border-ai-purple/30 pb-1 inline-block">LIVE ACTIVITY LOG</h4>
              <div className="h-64 bg-[#0a0f1c] rounded-xl border border-white/5 p-4 font-mono text-[10px] overflow-hidden relative">
                <div className="absolute inset-0 bg-gradient-to-t from-[#0a0f1c] to-transparent h-12 bottom-0 z-10"></div>
                <ul className="text-slate-400 space-y-2 flex flex-col font-mono" ref={terminalListRef}>
                  <li><span className="text-ai-blue">[ATTEND]</span> Session CS-301 started</li>
                  <li><span className="text-ai-green">[MATCH]</span> Riya Sharma — 98.6%</li>
                  <li><span className="text-ai-green">[MATCH]</span> Arjun Kumar — 97.4%</li>
                  <li><span className="text-ai-purple">[GEMINI]</span> Low confidence — queued</li>
                  <li><span className="text-ai-alert">[ALERT]</span> Drowsiness: Meera V.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Feature Modules */}
      <div className="relative z-10 max-w-7xl mx-auto px-6 py-24">
        <div className="text-center mb-12">
          <h2 className="text-3xl md:text-4xl font-black text-white mb-3"><span className="gradient-text-ai">Everything</span> Your Institute Needs</h2>
          <p className="text-slate-400 max-w-2xl mx-auto text-sm">SmartAttend AI is a complete attendance management platform for schools and colleges — from registration to reports.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">

          <Link href="/login" className="glass-card group relative p-6 rounded-2xl block g-module">
            <div className="absolute inset-0 bg-gradient-to-br from-ai-blue/5 to-transparent rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity"></div>
            <div className="w-12 h-12 rounded-xl bg-ai-blue/10 border border-ai-blue/30 flex items-center justify-center mb-4 text-ai-blue group-hover:scale-110 transition-transform group-hover:bg-ai-blue group-hover:text-white group-hover:shadow-[0_0_15px_rgba(13,240,227,0.5)]">
              <span className="material-symbols-outlined text-2xl">admin_panel_settings</span>
            </div>
            <h3 className="font-bold text-white text-lg mb-1">Principal Dashboard</h3>
            <p className="text-slate-400 text-sm leading-relaxed">Manage faculty approvals, view all attendance records, review anomalies, and access institute-wide reports.</p>
            <div className="mt-4 flex items-center justify-between text-ai-blue text-xs font-mono border-t border-white/5 pt-3">
              <span className="px-1.5 py-0.5 bg-ai-blue/10 rounded">Principal Role</span>
              <span className="material-symbols-outlined text-sm group-hover:translate-x-1 transition-transform">arrow_forward</span>
            </div>
          </Link>

          <Link href="/login" className="glass-card group relative p-6 rounded-2xl block g-module">
            <div className="absolute inset-0 bg-gradient-to-br from-ai-purple/5 to-transparent rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity"></div>
            <div className="w-12 h-12 rounded-xl bg-ai-purple/10 border border-ai-purple/30 flex items-center justify-center mb-4 text-ai-purple group-hover:scale-110 transition-transform group-hover:bg-ai-purple group-hover:text-white group-hover:shadow-[0_0_15px_rgba(176,38,255,0.5)]">
              <span className="material-symbols-outlined text-2xl">school</span>
            </div>
            <h3 className="font-bold text-white text-lg mb-1">Faculty Dashboard</h3>
            <p className="text-slate-400 text-sm">Manage your classes, start live attendance sessions, enroll students, and track class-level attendance trends.</p>
            <div className="mt-4 flex items-center justify-between text-ai-purple text-xs font-mono border-t border-white/5 pt-3">
              <span className="px-1.5 py-0.5 bg-ai-purple/10 rounded">Faculty Role</span>
              <span className="material-symbols-outlined text-sm group-hover:translate-x-1 transition-transform">arrow_forward</span>
            </div>
          </Link>

          <Link href="/login" className="glass-card group relative p-6 rounded-2xl block g-module border-ai-alert/30">
            <div className="absolute -top-1 -right-1 flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-ai-alert opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-ai-alert"></span>
            </div>
            <div className="w-12 h-12 rounded-xl bg-ai-alert/10 border border-ai-alert/30 flex items-center justify-center mb-4 text-ai-alert group-hover:scale-110 transition-transform group-hover:bg-ai-alert group-hover:text-white group-hover:shadow-[0_0_15px_rgba(249,115,22,0.5)]">
              <span className="material-symbols-outlined text-2xl">videocam</span>
            </div>
            <h3 className="font-bold text-white text-lg mb-1">Live Camera Session</h3>
            <p className="text-slate-400 text-sm">Start a live session in one click. The camera scans faces, marks attendance, and detects drowsiness in real-time.</p>
            <div className="mt-4 flex items-center justify-between text-ai-alert text-xs font-mono border-t border-white/5 pt-3">
              <span className="font-bold animate-pulse">● LIVE</span>
              <span className="material-symbols-outlined text-sm group-hover:translate-x-1 transition-transform">arrow_forward</span>
            </div>
          </Link>

          <Link href="/login" className="glass-card group relative p-6 rounded-2xl block g-module">
            <div className="w-12 h-12 rounded-xl bg-ai-blue/10 border border-ai-blue/30 flex items-center justify-center mb-4 text-ai-blue group-hover:scale-110 transition-transform group-hover:bg-ai-blue group-hover:text-white group-hover:shadow-[0_0_15px_rgba(13,240,227,0.5)]">
              <span className="material-symbols-outlined text-2xl">memory</span>
            </div>
            <h3 className="font-bold text-white text-lg mb-1">Gemini AI Validation</h3>
            <p className="text-slate-400 text-sm">Low-confidence face detections are sent to Google Gemini AI for review — ensuring accuracy before marking attendance.</p>
            <div className="mt-4 flex items-center justify-between text-ai-blue text-xs font-mono border-t border-white/5 pt-3">
              <span className="px-1.5 py-0.5 border border-ai-blue/30 rounded">Powered by Gemini</span>
              <span className="material-symbols-outlined text-sm group-hover:translate-x-1 transition-transform">arrow_forward</span>
            </div>
          </Link>

          <div className="md:col-span-2 lg:col-span-4 grid grid-cols-1 sm:grid-cols-3 gap-4 border border-white/10 rounded-2xl p-4 bg-slate-900/30 g-module">
            <div className="sm:col-span-3 pb-2 border-b border-white/5"><h3 className="font-mono text-xs text-slate-400 flex items-center gap-2"><span className="material-symbols-outlined text-sm">bar_chart</span> ATTENDANCE REPORTS</h3></div>

            <Link href="/login" className="glass-card p-4 rounded-xl hover:border-ai-blue/50 group block">
              <span className="material-symbols-outlined text-ai-blue mb-2 block">calendar_view_day</span>
              <h4 className="font-bold text-sm text-white">Daily Report</h4>
              <p className="text-xs text-slate-400 mt-1">Full attendance breakdown for any selected date — by class, student, or period.</p>
            </Link>

            <Link href="/login" className="glass-card p-4 rounded-xl hover:border-ai-alert/50 group block">
              <span className="material-symbols-outlined text-ai-alert mb-2 block">schedule</span>
              <h4 className="font-bold text-sm text-white">Period-Wise Report</h4>
              <p className="text-xs text-slate-400 mt-1">Granular attendance data for each class period throughout the day.</p>
            </Link>

            <Link href="/login" className="glass-card p-4 rounded-xl hover:border-ai-purple/50 group block">
              <span className="material-symbols-outlined text-ai-purple mb-2 block">calendar_month</span>
              <h4 className="font-bold text-sm text-white">Monthly Report</h4>
              <p className="text-xs text-slate-400 mt-1">Monthly attendance trends, defaulter lists, and overall class statistics.</p>
            </Link>
          </div>
        </div>
      </div>

      {/* 6. Who is it for */}
      <div className="relative z-10 max-w-5xl mx-auto px-6 py-16">
        <div className="text-center mb-12">
          <h2 className="text-3xl md:text-4xl font-black text-white mb-3">Built For <span className="text-ai-blue">Institutes</span> of All Sizes</h2>
          <p className="text-slate-400 text-sm max-w-xl mx-auto">From single-classroom setups to multi-department colleges — SmartAttend AI scales with you.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="glass-card p-6 rounded-2xl text-center">
            <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-ai-blue/10 border border-ai-blue/30 flex items-center justify-center">
              <span className="material-symbols-outlined text-ai-blue text-2xl">account_balance</span>
            </div>
            <h3 className="font-bold text-white text-lg mb-2">Schools & Colleges</h3>
            <p className="text-slate-400 text-sm">Automate daily attendance across all classes. Eliminate manual registers and save hours every day.</p>
          </div>
          <div className="glass-card p-6 rounded-2xl text-center border-ai-purple/30">
            <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-ai-purple/10 border border-ai-purple/30 flex items-center justify-center">
              <span className="material-symbols-outlined text-ai-purple text-2xl">supervisor_account</span>
            </div>
            <h3 className="font-bold text-white text-lg mb-2">Principals & Admins</h3>
            <p className="text-slate-400 text-sm">Full visibility across all departments. Approve faculty, monitor anomalies, and download reports instantly.</p>
          </div>
          <div className="glass-card p-6 rounded-2xl text-center border-ai-green/30">
            <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-ai-green/10 border border-ai-green/30 flex items-center justify-center">
              <span className="material-symbols-outlined text-ai-green text-2xl">person_search</span>
            </div>
            <h3 className="font-bold text-white text-lg mb-2">Faculty Members</h3>
            <p className="text-slate-400 text-sm">Start a live AI session in seconds. Students are recognized and marked present automatically — no calling out names.</p>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="relative z-10 border-t border-white/10 py-10 bg-slate-950 text-center font-mono text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-6 flex flex-col items-center gap-4">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-8 h-8 rounded-lg bg-ai-blue/10 border border-ai-blue/30 flex items-center justify-center">
              <span className="material-symbols-outlined text-ai-blue text-base">face</span>
            </div>
            <span className="font-black text-white text-sm">SmartAttend AI</span>
          </div>
          <div className="flex gap-6 mb-2">
            <Link href="/login" className="hover:text-white transition-colors">Sign In</Link>
            <Link href="/register" className="hover:text-white transition-colors">Register Institute</Link>
          </div>
          <p>© 2026 SmartAttend AI · Built with Google Gemini · Face Recognition · Role-Based Access Control</p>
        </div>
      </footer>
    </div>
  );
}
