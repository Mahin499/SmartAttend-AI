"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { Download, Search, ChevronLeft, ChevronRight, FileSpreadsheet, X, Clock, TrendingUp } from "lucide-react";
import { getInsforgeClient } from "@/utils/insforge/client";
import { AI_REPORT_ENDPOINT } from "@/utils/ai/service";
import { exportMonthlyXlsx, type AttendanceRow, type MonthlyStudentRow } from "@/utils/export-xlsx";

const CLASSES = ["All Classes", "CS-Batch-A", "CS-Batch-B", "CS-Batch-C"];
const MONTHS = [
    "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"
];

const PER_PAGE = 7;

export default function MonthlyReportPage() {
    const [allData, setAllData] = useState<any[]>([]);
    const [search, setSearch] = useState("");
    const [classFilter, setClassFilter] = useState("All Classes");
    const [month, setMonth] = useState(() => MONTHS[new Date().getMonth()]);
    const [year, setYear] = useState(() => new Date().getFullYear().toString());
    const [page, setPage] = useState(1);
    const [toast, setToast] = useState<string | null>(null);

    const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2500); };

    useEffect(() => {
        const client = getInsforgeClient();
        const fetchData = async () => {
            const currentMonthIndex = MONTHS.indexOf(month);
            const startDate = new Date(parseInt(year), currentMonthIndex, 1).toISOString().split('T')[0];
            const endDate = new Date(parseInt(year), currentMonthIndex + 1, 0).toISOString().split('T')[0];

            const { data, error } = await (client as any).database
                .from('attendance')
                .select(`
                    id,
                    status,
                    date,
                    students ( name, register_number ),
                    classes ( class_name, semester, department )
                `)
                .gte('date', startDate)
                .lte('date', endDate);

            if (!error && data) {
                const map = new Map();
                data.forEach((d: any) => {
                    const reg = d.students?.register_number || 'Unknown';
                    if (!map.has(reg)) {
                        map.set(reg, {
                            id: d.id,
                            name: d.students?.name || 'Unknown',
                            reg,
                            class: d.classes?.class_name || 'Unknown',
                            present: 0,
                            absent: 0,
                            late: 0,
                            total: 0
                        });
                    }
                    const s = map.get(reg);
                    // Avoid double counting if multiple periods on same day
                    s.total += 1;
                    const normalizedStatus = String(d.status || '').toLowerCase();
                    if (normalizedStatus === 'present') s.present += 1;
                    else if (normalizedStatus === 'absent') s.absent += 1;
                    else if (normalizedStatus === 'late') s.late += 1;
                });

                const formatted = Array.from(map.values()).map((s: any) => ({
                    ...s,
                    pct: s.total > 0 ? Math.round(((s.present + s.late) / s.total) * 100) : 0
                }));
                formatted.sort((a, b) => a.name.localeCompare(b.name));
                setAllData(formatted);
            }
        };
        fetchData();
    }, [month, year]);

    const filtered = useMemo(() => allData.filter(s => {
        if (search && !s.name.toLowerCase().includes(search.toLowerCase()) && !s.reg.includes(search)) return false;
        if (classFilter !== "All Classes" && s.class !== classFilter) return false;
        return true;
    }), [allData, search, classFilter]);

    const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
    const pageData = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

    return (
        <div className="flex-1 overflow-y-auto w-full relative">
            {toast && <div className="fixed top-4 right-4 z-50 px-5 py-3 bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold rounded-xl shadow-2xl">{toast}</div>}
            <div className="p-4 md:p-8 max-w-7xl mx-auto flex flex-col gap-6 pb-20">

                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
                            <Link href="/dashboard" className="hover:text-primary">Dashboard</Link><span>/</span>
                            <span className="text-slate-900 dark:text-white font-medium">Monthly Stats</span>
                        </div>
                        <h1 className="text-3xl font-black text-slate-900 dark:text-white tracking-tight">Monthly Attendance</h1>
                        <p className="text-slate-500 dark:text-slate-400 mt-1">Aggregated monthly attendance records by student</p>
                    </div>
                    <div className="flex gap-3">
                        <button onClick={() => showToast("PDF Export coming soon...")} className="flex items-center gap-2 px-4 py-2 border border-border-light dark:border-slate-700 rounded-lg text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-sm font-medium shadow-sm">
                            <Download size={16} /> Export PDF
                        </button>
                        <button onClick={async () => {
                            try {
                                const monthIndex = MONTHS.indexOf(month) + 1;
                                const res = await fetch(`${AI_REPORT_ENDPOINT}?month=${monthIndex}&year=${year}`);
                                const result = await res.json();
                                const rawData = result.data;
                                if (!rawData || rawData.length === 0) {
                                    showToast("No data available to export for this month.");
                                    return;
                                }
                                // Build summary from allData (already aggregated)
                                const summaryRows: MonthlyStudentRow[] = allData.map((s: any) => ({
                                    name: s.name,
                                    register_number: s.reg,
                                    class_name: s.class,
                                    present: s.present,
                                    absent: s.absent,
                                    late: s.late,
                                    total: s.total,
                                    percentage: s.pct,
                                }));
                                // Build daily breakdown
                                const dailyRows: AttendanceRow[] = rawData.map((r: any) => ({
                                    name: r.name,
                                    register_number: r.register_number,
                                    class_name: r.class_name || "N/A",
                                    department: r.department || "N/A",
                                    date: r.date,
                                    period: r.period || "LIVE_SESSION",
                                    marked_time: r.marked_time,
                                    status: r.status,
                                    confidence: r.confidence,
                                }));
                                exportMonthlyXlsx(summaryRows, dailyRows, month, year);
                                showToast(`Exported monthly report to Excel (.xlsx)`);
                            } catch {
                                showToast("Export failed. AI service unreachable.");
                            }
                        }} className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors text-sm font-medium shadow-sm">
                            <FileSpreadsheet size={16} /> Export Excel
                        </button>
                    </div>
                </div>

                {/* Quick Stats */}
                <div className="grid grid-cols-3 gap-4">
                    {[
                        { label: "Present", count: filtered.reduce((sum, s) => sum + s.present, 0), color: "text-emerald-600 dark:text-emerald-400" },
                        { label: "Absent", count: filtered.reduce((sum, s) => sum + s.absent, 0), color: "text-red-600 dark:text-red-400" },
                        { label: "Late", count: filtered.reduce((sum, s) => sum + s.late, 0), color: "text-amber-600 dark:text-amber-400" },
                    ].map(s => (
                        <div key={s.label} className="bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark rounded-xl p-4">
                            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{s.label}</p>
                            <p className={`text-3xl font-black mt-1 ${s.color}`}>{s.count}</p>
                        </div>
                    ))}
                </div>

                {/* Filters */}
                <div className="bg-surface-light dark:bg-surface-dark border border-border-light dark:border-slate-700/50 rounded-xl p-4 shadow-sm">
                    <div className="flex flex-wrap gap-3 items-end">
                        <div className="flex-1 min-w-[160px]">
                            <label className="label-xs block mb-1.5">Class</label>
                            <select value={classFilter} onChange={e => { setClassFilter(e.target.value); setPage(1); }} className="field-input cursor-pointer">
                                {CLASSES.map(c => <option key={c}>{c}</option>)}
                            </select>
                        </div>
                        <div className="flex-1 min-w-[140px]">
                            <label className="label-xs block mb-1.5">Month</label>
                            <select value={month} onChange={e => { setMonth(e.target.value); setPage(1); }} className="field-input cursor-pointer">
                                {MONTHS.map(m => <option key={m}>{m}</option>)}
                            </select>
                        </div>
                        <div className="flex-1 min-w-[140px]">
                            <label className="label-xs block mb-1.5">Year</label>
                            <select value={year} onChange={e => { setYear(e.target.value); setPage(1); }} className="field-input cursor-pointer">
                                {["2024", "2025", "2026", "2027"].map(y => <option key={y}>{y}</option>)}
                            </select>
                        </div>
                        <div className="flex-1 min-w-[180px]">
                            <label className="label-xs block mb-1.5">Search</label>
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                                <input value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} placeholder="Name or Reg No." className="field-input pl-9" />
                            </div>
                        </div>
                        <button onClick={() => { setSearch(""); setClassFilter("All Classes"); setMonth(MONTHS[new Date().getMonth()]); setYear(new Date().getFullYear().toString()); setPage(1); }}
                            className="px-4 py-2.5 border border-border-light dark:border-slate-700 rounded-xl text-slate-400 hover:text-red-400 text-sm font-semibold transition-colors flex items-center gap-1.5 h-[42px]">
                            <X size={14} /> Clear
                        </button>
                    </div>
                </div>

                {/* Table */}
                <div className="bg-surface-light dark:bg-surface-dark border border-border-light dark:border-slate-700/50 rounded-xl overflow-hidden shadow-sm">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left min-w-[700px]">
                            <thead className="bg-slate-50 dark:bg-slate-800/40 border-b border-border-light dark:border-slate-700">
                                <tr>
                                    {["Student", "Class", "Present", "Absent", "Late", "Attendance %"].map(h => (
                                        <th key={h} className="px-5 py-4 text-xs font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border-light dark:divide-slate-700/50">
                                {pageData.length === 0 ? (
                                    <tr><td colSpan={6} className="py-12 text-center text-slate-400">No records match your filter</td></tr>
                                ) : pageData.map(s => (
                                    <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/20 transition-colors">
                                        <td className="px-5 py-4">
                                            <div className="font-bold text-slate-900 dark:text-white text-sm">{s.name}</div>
                                            <div className="text-xs text-slate-500 mt-0.5 font-mono">{s.reg}</div>
                                        </td>
                                        <td className="px-5 py-4 text-sm text-slate-600 dark:text-slate-300">{s.class}</td>
                                        <td className="px-5 py-4 text-sm font-semibold text-emerald-600 dark:text-emerald-400">{s.present}</td>
                                        <td className="px-5 py-4 text-sm font-semibold text-red-600 dark:text-red-400">{s.absent}</td>
                                        <td className="px-5 py-4 text-sm font-semibold text-amber-600 dark:text-amber-400">{s.late}</td>
                                        <td className="px-5 py-4">
                                            <div className="flex items-center gap-2">
                                                <div className="w-12 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                                                    <div className={`h-full ${s.pct >= 75 ? "bg-emerald-500" : s.pct >= 60 ? "bg-amber-500" : "bg-red-500"} rounded-full`} style={{ width: `${s.pct}%` }} />
                                                </div>
                                                <span className={`text-xs font-bold ${s.pct >= 75 ? "text-emerald-600 dark:text-emerald-400" : s.pct >= 60 ? "text-amber-600 dark:text-amber-400" : "text-red-600 dark:text-red-400"}`}>{s.pct}%</span>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <div className="p-4 border-t border-border-light dark:border-slate-700/50 flex items-center justify-between">
                        <span className="text-sm text-slate-500">Showing {Math.min((page - 1) * PER_PAGE + 1, filtered.length)}–{Math.min(page * PER_PAGE, filtered.length)} of {filtered.length}</span>
                        <div className="flex gap-1">
                            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="p-1.5 rounded text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"><ChevronLeft size={18} /></button>
                            {Array.from({ length: totalPages }, (_, i) => (
                                <button key={i} onClick={() => setPage(i + 1)} className={`w-8 h-8 rounded text-xs font-bold transition-colors ${page === i + 1 ? "bg-primary text-white" : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"}`}>{i + 1}</button>
                            ))}
                            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="p-1.5 rounded text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"><ChevronRight size={18} /></button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
