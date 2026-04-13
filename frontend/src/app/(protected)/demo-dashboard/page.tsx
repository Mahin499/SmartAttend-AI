"use client";

import { Users, Target, Zap, AlertCircle, BarChart3, Clock, ArrowUpRight, ShieldCheck, Download, Loader2 } from "lucide-react";
import { useStudentCount, useAvgAttendance, useAnomalyCount, useRecentAttendance } from "@/utils/insforge/realtime";
import { useState, useEffect } from "react";
import { exportAttendanceToExcel } from "@/utils/export/excel";

export default function DemoDashboardPage() {
    const studentCount = useStudentCount();
    const avgAttendance = useAvgAttendance();
    const anomalyCount = useAnomalyCount();
    const recentAttendance = useRecentAttendance(5);

    const [isExporting, setIsExporting] = useState(false);

    const handleQuickExport = () => {
        setIsExporting(true);
        const data = recentAttendance.map(entry => ({
            name: entry.students?.name || "Unknown",
            register_number: entry.students?.register_number || "REG-X",
            date: new Date(entry.marked_time).toLocaleDateString(),
            time: new Date(entry.marked_time).toLocaleTimeString(),
            status: entry.status,
            confidence: entry.confidence || 0.95
        }));
        
        setTimeout(() => {
            exportAttendanceToExcel(data, `Demo_Master_Report.xlsx`);
            setIsExporting(false);
        }, 800);
    };

    return (
        <div className="flex-1 overflow-y-auto bg-slate-50 p-6 md:p-10 font-sans min-h-screen">
            <div className="max-w-7xl mx-auto">
                
                {/* Demo Header */}
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-10 gap-6">
                    <div>
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-600 text-[10px] font-black tracking-widest uppercase mb-3">
                           <ShieldCheck size={12} /> Mode: Presentation Demo
                        </div>
                        <h1 className="text-4xl font-black text-slate-900 tracking-tight">AI Insights Dashboard</h1>
                        <p className="text-slate-500 mt-2 font-medium">Real-time edge recognition metrics and intelligence</p>
                    </div>

                    <div className="flex gap-4">
                        <button 
                            onClick={handleQuickExport}
                            disabled={isExporting}
                            className="bg-white border border-slate-200 px-6 py-3 rounded-2xl text-slate-700 font-bold text-sm flex items-center gap-2 hover:bg-slate-50 transition-all shadow-sm group disabled:opacity-50"
                        >
                            {isExporting ? <Loader2 className="animate-spin" size={18} /> : <Download size={18} className="group-hover:translate-y-0.5 transition-transform" />} 
                            Master Export
                        </button>
                    </div>
                </div>

                {/* Grid 1: Key Performance Indicators */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-10">
                    
                    {/* Active Enrollment */}
                    <div className="relative bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-xl overflow-hidden group">
                        <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-500/5 rounded-bl-[100px] transition-all group-hover:bg-cyan-500/10"></div>
                        <div className="flex justify-between items-start mb-6">
                            <div className="p-4 bg-cyan-500 text-white rounded-2xl shadow-lg shadow-cyan-500/30">
                                <Users size={28} />
                            </div>
                            <span className="text-[10px] font-black text-cyan-600 bg-cyan-50 px-3 py-1 rounded-full uppercase tracking-widest">REALTIME</span>
                        </div>
                        <p className="text-slate-500 text-xs font-bold uppercase tracking-widest">Enrolled Students</p>
                        <h3 className="text-4xl font-black text-slate-900 mt-2">{studentCount ?? '...'}</h3>
                        <p className="text-xs text-slate-400 mt-4 flex items-center gap-1">
                            <ArrowUpRight size={14} className="text-emerald-500" /> <span className="text-emerald-500 font-bold">+12%</span> vs last month
                        </p>
                    </div>

                    {/* Recognition Quality */}
                    <div className="relative bg-slate-900 p-8 rounded-[2.5rem] text-white shadow-2xl overflow-hidden group">
                        <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-bl-[100px]"></div>
                        <div className="flex justify-between items-start mb-6">
                            <div className="p-4 bg-white text-slate-900 rounded-2xl">
                                <Target size={28} />
                            </div>
                            <span className="text-[10px] font-black text-emerald-400 bg-white/10 px-3 py-1 rounded-full uppercase tracking-widest">OPTIMAL</span>
                        </div>
                        <p className="text-slate-400 text-xs font-bold uppercase tracking-widest">Avg Recognition Acc.</p>
                        <h3 className="text-4xl font-black mt-2">{avgAttendance ?? '0'}%</h3>
                        <div className="mt-6 h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                           <div className="h-full bg-emerald-500 w-[94%]" />
                        </div>
                    </div>

                    {/* AI Security Status */}
                    <div className="relative bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-xl overflow-hidden group">
                         <div className="flex justify-between items-start mb-6">
                            <div className={`p-4 ${anomalyCount && anomalyCount > 0 ? 'bg-red-500' : 'bg-slate-100'} text-${anomalyCount && anomalyCount > 0 ? 'white' : 'slate-400'} rounded-2xl`}>
                                <Zap size={28} />
                            </div>
                            <div className={`text-[10px] font-black ${anomalyCount && anomalyCount > 0 ? 'text-red-500' : 'text-slate-400'} uppercase tracking-widest`}>
                               {anomalyCount && anomalyCount > 0 ? 'ANOMALY DETECTED' : 'SYSTEM SECURE'}
                            </div>
                        </div>
                        <p className="text-slate-500 text-xs font-bold uppercase tracking-widest">Critical Guard</p>
                        <h3 className="text-4xl font-black text-slate-900 mt-2">{anomalyCount ?? 0}</h3>
                        <p className="text-xs text-slate-400 mt-4 font-medium italic">All perimeter sensors active</p>
                    </div>
                </div>

                {/* Grid 2: Charts and Tables */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
                    
                    {/* Live Heatmap Visualization */}
                    <div className="lg:col-span-2 bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-lg">
                        <div className="flex justify-between items-center mb-10">
                            <div>
                                <h3 className="text-xl font-black text-slate-900">Attendance Velocity</h3>
                                <p className="text-slate-400 text-xs font-medium">Session density for current semester</p>
                            </div>
                            <div className="flex gap-2">
                                <span className="w-3 h-3 rounded-full bg-cyan-500"></span>
                                <span className="w-3 h-3 rounded-full bg-slate-200"></span>
                            </div>
                        </div>
                        
                        <div className="h-[280px] w-full flex items-end justify-between gap-4">
                            {[40, 65, 50, 85, 95, 70, 80, 45, 90, 75].map((h, i) => (
                                <div key={i} className="flex-1 bg-slate-50 rounded-t-2xl relative group cursor-pointer hover:bg-slate-100 transition-colors">
                                    <div 
                                        className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-cyan-600 to-cyan-400 rounded-t-2xl transition-all duration-700"
                                        style={{ height: `${h}%` }}
                                    >
                                        <div className="opacity-0 group-hover:opacity-100 absolute -top-10 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[10px] font-bold px-2 py-1 rounded-md transition-opacity">
                                            {h}%
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div className="flex justify-between mt-6 text-[10px] font-black text-slate-400 uppercase tracking-widest px-2">
                           <span>Mon</span>
                           <span>Tue</span>
                           <span>Wed</span>
                           <span>Thu</span>
                           <span>Fri</span>
                           <span>Sat</span>
                        </div>
                    </div>

                    {/* Verification Log */}
                    <div className="bg-slate-900 p-8 rounded-[2.5rem] text-white shadow-2xl flex flex-col">
                        <div className="flex items-center gap-3 mb-8 border-b border-white/10 pb-4">
                            <BarChart3 className="text-cyan-400" size={24} />
                            <h3 className="font-black text-lg">Verification Log</h3>
                        </div>
                        
                        <div className="flex-1 space-y-4">
                            {recentAttendance.map((entry, i) => (
                                <div key={i} className="flex items-center justify-between p-4 rounded-3xl bg-white/5 border border-white/10 hover:bg-white/10 transition-colors">
                                    <div className="flex items-center gap-4">
                                        <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center font-black text-xs">
                                            {entry.students?.name?.charAt(0) || '?'}
                                        </div>
                                        <div>
                                            <p className="font-bold text-sm leading-tight">{entry.students?.name || 'Subject X'}</p>
                                            <p className="text-[10px] text-slate-500 uppercase tracking-widest mt-0.5">{new Date(entry.marked_time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</p>
                                        </div>
                                    </div>
                                    <div className="text-emerald-400 text-[10px] font-black tracking-widest translate-x-2">PASS</div>
                                </div>
                            ))}
                            {recentAttendance.length === 0 && (
                                <div className="h-full flex flex-col items-center justify-center text-slate-600 gap-4">
                                    <Clock size={40} className="opacity-20" />
                                    <p className="text-xs font-bold uppercase tracking-widest text-center">Polling for incoming identification data...</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Footer Section */}
                <div className="mt-10 p-8 bg-white/50 backdrop-blur rounded-[2rem] border border-slate-200 flex flex-col md:flex-row items-center justify-between gap-6">
                    <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-2xl bg-slate-900 flex items-center justify-center text-white">
                            <Zap size={24} />
                        </div>
                        <div>
                            <p className="text-slate-900 font-bold text-sm">Autonomous Identity Engine</p>
                            <p className="text-slate-500 text-xs">Processing via Edge Infrastructure (Browser-Native)</p>
                        </div>
                    </div>
                    <div className="flex gap-4">
                         <div className="flex flex-col items-end">
                             <p className="text-slate-400 text-[10px] font-bold uppercase tracking-widest mb-1">Service Integrity</p>
                             <p className="text-xs font-bold text-emerald-600 flex items-center gap-1.5">
                                 <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                 ACTIVE & VERIFIED
                             </p>
                         </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
