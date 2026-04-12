"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
    Users, CheckCircle, Moon, BookOpen, Video, Clock, UserPlus,
    Eye, Meh, EyeOff, ArrowRight, Loader2, AlertCircle, TrendingUp
} from "lucide-react";
import { getInsforgeClient } from "@/utils/insforge/client";

export default function FacultyDashboardPage() {
    const [loading, setLoading] = useState(false);
    const [myStudentCount, setMyStudentCount] = useState<number | null>(null);

    // Fetch real student count for the logged-in faculty from the DB
    useEffect(() => {
        const insforge = getInsforgeClient();
        insforge.auth.getCurrentSession().then(async ({ data }) => {
            const userId = data?.session?.user?.id;
            if (!userId) return;

            // Step 1: get classes assigned to this faculty
            const { data: classes } = await (insforge as any).database
                .from('classes')
                .select('id')
                .eq('faculty_id', userId);

            if (!classes || classes.length === 0) {
                setMyStudentCount(0);
                return;
            }

            const classIds = classes.map((c: { id: string }) => c.id);

            // Step 2: count students in those classes
            const { count } = await (insforge as any).database
                .from('students')
                .select('id', { count: 'exact', head: true })
                .in('class_id', classIds);

            setMyStudentCount(count ?? 0);
        });
    }, []);

    // This is now a pure dashboard for the logged-in Faculty member
    // The Principal-only approval logic has been moved to /faculty-approvals

    return (
        <div className="flex-1 overflow-y-auto p-4 md:p-8 w-full overflow-x-hidden bg-[#0d1117]">
            <div className="max-w-7xl mx-auto space-y-8">

                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-black text-white">Faculty Dashboard</h1>
                        <p className="text-slate-400 text-sm mt-1">Manage your classes and monitor student engagement</p>
                    </div>
                    <div className="flex items-center gap-2 px-4 py-2 bg-primary/10 border border-primary/20 rounded-xl">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                        <span className="text-emerald-400 text-sm font-bold">Account Approved</span>
                    </div>
                </div>

                {/* KPI Stats */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
                    <div className="bg-[#161b22] p-5 rounded-2xl border border-white/10 shadow-sm hover:shadow-md transition-shadow group">
                        <div className="flex justify-between items-start mb-4">
                            <div className="p-2.5 bg-primary/20 rounded-xl text-primary group-hover:scale-110 transition-transform"><Users size={24} /></div>
                            <span className="text-xs font-bold text-emerald-400 bg-emerald-400/10 px-2 py-0.5 rounded">+3</span>
                        </div>
                        <p className="text-slate-400 text-sm">My Students</p>
                        <h3 className="text-3xl font-black text-white mt-1">
                            {myStudentCount === null ? <Loader2 size={22} className="animate-spin text-primary" /> : myStudentCount}
                        </h3>
                    </div>
                    <div className="bg-[#161b22] p-5 rounded-2xl border border-white/10 shadow-sm hover:shadow-md transition-shadow group">
                        <div className="flex justify-between items-start mb-4">
                            <div className="p-2.5 bg-emerald-500/20 rounded-xl text-emerald-400 group-hover:scale-110 transition-transform"><CheckCircle size={24} /></div>
                            <span className="text-xs font-bold text-emerald-400 bg-emerald-400/10 px-2 py-0.5 rounded">+1.2%</span>
                        </div>
                        <p className="text-slate-400 text-sm">Today's Avg Attendance</p>
                        <h3 className="text-3xl font-black text-white mt-1">89%</h3>
                    </div>
                    <div className="bg-[#161b22] p-5 rounded-2xl border border-white/10 shadow-sm hover:shadow-md transition-shadow group">
                        <div className="flex justify-between items-start mb-4">
                            <div className="p-2.5 bg-indigo-500/20 rounded-xl text-indigo-400 group-hover:scale-110 transition-transform"><Moon size={24} /></div>
                            <span className="text-xs font-bold text-red-400 bg-red-400/10 px-2 py-0.5 rounded">Alert</span>
                        </div>
                        <p className="text-slate-400 text-sm">Drowsy Detections</p>
                        <h3 className="text-3xl font-black text-white mt-1">7</h3>
                    </div>
                    <div className="bg-[#161b22] p-5 rounded-2xl border border-white/10 shadow-sm hover:shadow-md transition-shadow group">
                        <div className="flex justify-between items-start mb-4">
                            <div className="p-2.5 bg-amber-500/20 rounded-xl text-amber-400 group-hover:scale-110 transition-transform"><Clock size={24} /></div>
                        </div>
                        <p className="text-slate-400 text-sm">Active Lab Sessions</p>
                        <h3 className="text-3xl font-black text-white mt-1">2</h3>
                    </div>
                </div>

                {/* Main Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

                    {/* Left: Assigned Classes + Chart */}
                    <div className="lg:col-span-2 space-y-6">

                        {/* Chart Placeholder */}
                        <div className="bg-[#161b22] rounded-2xl border border-white/10 p-6 shadow-sm">
                            <div className="flex justify-between items-center mb-6">
                                <div>
                                    <h3 className="text-lg font-bold text-white">Attendance Trend — This Week</h3>
                                    <p className="text-sm text-slate-400">CS-Batch-2024-A &bull; Computer Science</p>
                                </div>
                                <select className="bg-[#0d1117] text-white text-sm rounded-lg px-3 py-2 border border-white/10 focus:ring-1 focus:ring-primary outline-none">
                                    <option>CS-Batch-2024-A</option>
                                    <option>CS-Batch-2024-B</option>
                                </select>
                            </div>
                            <div className="h-48 w-full bg-[#0d1117] rounded-xl flex items-center justify-center border border-dashed border-white/10">
                                <p className="text-slate-500 text-sm font-medium">Chart Visualization Placeholder</p>
                            </div>
                        </div>

                        {/* My Classes Table */}
                        <div className="bg-[#161b22] rounded-2xl border border-white/10 overflow-hidden shadow-sm">
                            <div className="px-6 py-5 border-b border-white/5 flex justify-between items-center">
                                <h3 className="font-bold text-white text-lg tracking-tight">Assigned Classes</h3>
                                <Link href="/classes" className="text-primary text-sm font-medium hover:underline">View All</Link>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left">
                                    <thead className="bg-[#0d1117]">
                                        <tr>
                                            <th className="px-6 py-3 text-xs font-black text-slate-500 uppercase tracking-widest">Class</th>
                                            <th className="px-6 py-3 text-xs font-black text-slate-500 uppercase tracking-widest">Students</th>
                                            <th className="px-6 py-3 text-xs font-black text-slate-500 uppercase tracking-widest">Today's Att.</th>
                                            <th className="px-6 py-3 text-xs font-black text-slate-500 uppercase tracking-widest text-right">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                        <tr className="hover:bg-white/[0.02] transition-colors">
                                            <td className="px-6 py-4">
                                                <div className="font-bold text-white text-sm">CS-Batch-2024-A</div>
                                                <div className="text-xs text-slate-400">Computer Science · Sem 5</div>
                                            </td>
                                            <td className="px-6 py-4 text-sm text-slate-300">42</td>
                                            <td className="px-6 py-4"><span className="text-emerald-400 font-black text-sm">91%</span></td>
                                            <td className="px-6 py-4 text-right">
                                                <Link href="/live-session" className="inline-flex px-4 py-1.5 bg-primary/10 text-primary text-xs font-bold rounded-xl hover:bg-primary hover:text-white transition-all">TAKE ATTENDANCE</Link>
                                            </td>
                                        </tr>
                                        <tr className="hover:bg-white/[0.02] transition-colors">
                                            <td className="px-6 py-4">
                                                <div className="font-bold text-white text-sm">CS-Batch-2024-B</div>
                                                <div className="text-xs text-slate-400">Computer Science · Sem 5</div>
                                            </td>
                                            <td className="px-6 py-4 text-sm text-slate-300">38</td>
                                            <td className="px-6 py-4"><span className="text-amber-400 font-black text-sm">78%</span></td>
                                            <td className="px-6 py-4 text-right">
                                                <Link href="/live-session" className="inline-flex px-4 py-1.5 bg-primary/10 text-primary text-xs font-bold rounded-xl hover:bg-primary hover:text-white transition-all">TAKE ATTENDANCE</Link>
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>

                    {/* Right: AI Analytics + Quick Actions */}
                    <div className="space-y-6">
                        <div className="bg-[#161b22] rounded-2xl border border-white/10 p-6 shadow-sm">
                            <div className="flex justify-between items-center mb-4">
                                <h3 className="font-bold text-white">AI Attention Monitor</h3>
                                <span className="flex items-center gap-1.5 text-[10px] font-black uppercase text-emerald-400 bg-emerald-400/10 px-2 py-1 rounded-full border border-emerald-400/20">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span> Live
                                </span>
                            </div>
                            <div className="space-y-4">
                                {[
                                    { label: "Attentive Students", pct: 78, color: "bg-emerald-500", Icon: Eye, cls: "text-emerald-400" },
                                    { label: "Distracted", pct: 15, color: "bg-amber-500", Icon: Meh, cls: "text-amber-400" },
                                    { label: "Drowsy / Sleeping", pct: 7, color: "bg-indigo-500", Icon: EyeOff, cls: "text-indigo-400", valueCls: "text-red-400" },
                                ].map(s => (
                                    <div key={s.label}>
                                        <div className="flex justify-between items-center mb-1.5">
                                            <div className="flex items-center gap-2.5">
                                                <s.Icon className={s.cls} size={16} />
                                                <span className="text-xs text-slate-300 font-bold">{s.label}</span>
                                            </div>
                                            <span className={`text-xs font-black ${s.valueCls || "text-white"}`}>{s.pct}%</span>
                                        </div>
                                        <div className="h-1.5 bg-[#0d1117] rounded-full overflow-hidden">
                                            <div className={`h-full ${s.color} rounded-full transition-all duration-1000`} style={{ width: `${s.pct}%` }} />
                                        </div>
                                    </div>
                                ))}
                                <div className="mt-6 p-4 bg-indigo-500/10 border border-indigo-500/20 rounded-xl">
                                    <div className="flex items-center gap-2 mb-2">
                                        <AlertCircle size={14} className="text-indigo-400" />
                                        <p className="text-xs text-indigo-300 font-black uppercase tracking-wider">Sleep Detection Alert</p>
                                    </div>
                                    <p className="text-xs text-slate-400 leading-relaxed">7 students flagged as drowsy in Lab-04. Review AI Validation Queue for action.</p>
                                    <Link href="/ai-validation" className="inline-flex mt-3 text-[10px] font-black text-primary hover:text-white items-center gap-1.5 transition-colors uppercase tracking-widest">
                                        View Details <ArrowRight size={12} />
                                    </Link>
                                </div>
                            </div>
                        </div>

                        <div className="bg-[#161b22] rounded-2xl border border-white/10 p-6 shadow-sm">
                            <h3 className="font-bold text-white mb-4">Quick Actions</h3>
                            <div className="grid grid-cols-1 gap-2.5">
                                <Link href="/live-session" className="flex items-center gap-3 p-3 rounded-xl bg-[#0d1117] border border-white/5 hover:border-primary/40 hover:bg-primary/5 transition-all group">
                                    <div className="p-2 rounded-lg bg-primary/20 text-primary group-hover:scale-110 transition-transform"><Video size={18} /></div>
                                    <span className="text-sm font-bold text-slate-300 group-hover:text-white transition-colors">Start Live Attendance</span>
                                </Link>
                                <Link href="/reports/period-wise" className="flex items-center gap-3 p-3 rounded-xl bg-[#0d1117] border border-white/5 hover:border-emerald-500/40 hover:bg-emerald-500/5 transition-all group">
                                    <div className="p-2 rounded-lg bg-emerald-500/20 text-emerald-400 group-hover:scale-110 transition-transform"><Clock size={18} /></div>
                                    <span className="text-sm font-bold text-slate-300 group-hover:text-white transition-colors">Period-Wise Report</span>
                                </Link>
                                <Link href="/students" className="flex items-center gap-3 p-3 rounded-xl bg-[#0d1117] border border-white/5 hover:border-violet-500/40 hover:bg-violet-500/5 transition-all group">
                                    <div className="p-2 rounded-lg bg-violet-500/20 text-violet-400 group-hover:scale-110 transition-transform"><UserPlus size={18} /></div>
                                    <span className="text-sm font-bold text-slate-300 group-hover:text-white transition-colors">Enroll New Student</span>
                                </Link>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
