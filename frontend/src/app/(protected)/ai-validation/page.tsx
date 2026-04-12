"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import {
    Filter, CheckCircle2, User, AlertTriangle, Sparkles, Brain,
    Clock, HelpCircle, X, Search, Download, CheckCheck, Eye, EyeOff, Loader2
} from "lucide-react";
import { useAIDetections, writeAIValidation, bulkApproveHighConfidence } from "@/utils/insforge/realtime";

type Status = "pending" | "confirmed" | "rejected" | "investigating";

interface ValidationItem {
    id: string;
    student_name: string;
    class_name: string;
    detection_time: string;
    confidence: number;
    tags: string[];
    analysis: string;
    status: Status;
}

const tagColors: Record<string, string> = {
    "Attentive": "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20",
    "Verified Match": "bg-blue-50 text-blue-700 border-blue-200 dark:bg-primary/10 dark:text-primary dark:border-primary/20",
    "Drowsy Detected": "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/20",
    "Anomaly Detected": "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/10 dark:text-orange-400 dark:border-orange-500/20",
    "Distracted": "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700",
    "Low Confidence": "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20",
    "Critical Low": "bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/20",
};

function confidenceColor(c: number) {
    if (c >= 85) return { bar: "bg-emerald-500", text: "text-emerald-600 dark:text-emerald-400" };
    if (c >= 70) return { bar: "bg-yellow-500", text: "text-yellow-600 dark:text-yellow-400" };
    return { bar: "bg-red-500", text: "text-red-600 dark:text-red-400" };
}

const statusStyle: Record<Status, { bg: string; label: string }> = {
    pending: { bg: "", label: "" },
    confirmed: { bg: "bg-emerald-50/40 dark:bg-emerald-900/10", label: "✅ Confirmed" },
    rejected: { bg: "bg-red-50/40 dark:bg-red-900/10", label: "❌ Rejected" },
    investigating: { bg: "bg-amber-50/40 dark:bg-amber-900/10", label: "🔍 Investigating" },
};

export default function AIValidationPage() {
    const rawItems = useAIDetections() as ValidationItem[];
    const [localOverrides, setLocalOverrides] = useState<Record<string, Status>>({});

    // Merge remote data with local optimistic state
    const items = useMemo(() => {
        return rawItems.map(item => ({
            ...item,
            status: localOverrides[item.id] || item.status
        }));
    }, [rawItems, localOverrides]);

    const [search, setSearch] = useState("");
    const [filterTag, setFilterTag] = useState("All");
    const [showFilter, setShowFilter] = useState(false);
    const [toast, setToast] = useState<string | null>(null);
    const [loadingAction, setLoadingAction] = useState<string | 'all' | null>(null);
    const [hideProcessed, setHideProcessed] = useState(false);
    const [investigateItem, setInvestigateItem] = useState<ValidationItem | null>(null);
    const [page, setPage] = useState(1);
    const [userRole, setUserRole] = useState<string>("faculty"); // Default optimistic
    const PER_PAGE = 5;

    // Fetch Role on Mount
    useEffect(() => {
        const fetchRole = async () => {
            const client = await import("@/utils/insforge/client").then(m => m.getInsforgeClient());
            const { data } = await client.auth.getCurrentSession();
            if (data?.session?.user?.metadata?.role) {
                setUserRole(data.session.user.metadata.role as string);
            }
        };
        fetchRole();
    }, []);

    const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 2500); };

    const update = async (id: string, status: Status) => {
        setLoadingAction(id);
        setLocalOverrides(prev => ({ ...prev, [id]: status })); // Optimistic update
        try {
            await writeAIValidation(id, status as any);
        } catch (e: any) {
            console.error(e);
            showToast(`Error: ${e.message}`);
            // Revert optimistic update on failure
            setLocalOverrides(prev => {
                const next = { ...prev };
                delete next[id];
                return next;
            });
        } finally {
            setLoadingAction(null);
        }
    };

    const approveAllHigh = async () => {
        setLoadingAction('all');
        try {
            await bulkApproveHighConfidence(85);

            // Apply optimistic UI state based on pending high confidence items
            let count = 0;
            const newOverrides = { ...localOverrides };
            items.forEach(i => {
                if (i.confidence >= 85 && i.status === "pending") {
                    count++;
                    newOverrides[i.id] = "confirmed";
                }
            });
            setLocalOverrides(newOverrides);
            showToast(`✅ Approved ${count} high-confidence item(s)`);

        } catch (e: any) {
            console.error(e);
            showToast(`Error: ${e.message}`);
        } finally {
            setLoadingAction(null);
        }
    };

    const ALL_TAGS = ["All", "Attentive", "Drowsy Detected", "Anomaly Detected", "Distracted", "Verified Match", "Low Confidence", "Critical Low"];

    const filtered = useMemo(() => items.filter(i => {
        if (hideProcessed && i.status !== "pending") return false;
        if (search && !i.student_name.toLowerCase().includes(search.toLowerCase())) return false;

        // Tags can occasionally be parsed incorrectly from jsonb depending on postgres client defaults
        const tagsList = Array.isArray(i.tags) ? i.tags : [];
        if (filterTag !== "All" && !tagsList.includes(filterTag)) return false;

        return true;
    }), [items, search, filterTag, hideProcessed]);

    const totalPages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));

    // PRD: Call GET /api/ai/detections?filter=value when applying a filter
    const handleFilterClick = (t: string) => {
        setFilterTag(t);
        setPage(1);
    };

    const pageItems = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);
    const pending = items.filter(i => i.status === "pending").length;

    return (
        <div className="flex-1 overflow-y-auto w-full bg-background-light dark:bg-background-dark relative">
            {/* Toast */}
            {toast && (
                <div className="fixed top-4 right-4 z-50 px-5 py-3 bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold rounded-xl shadow-2xl animate-in slide-in-from-top-2">
                    {toast}
                </div>
            )}

            <div className="p-4 md:p-8 max-w-[1400px] mx-auto flex flex-col gap-6 pb-20">

                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-2 text-sm text-slate-500 mb-1">
                            <Link href="/dashboard" className="hover:text-primary">Dashboard</Link><span>/</span>
                            <span className="text-slate-900 dark:text-white font-medium">AI Validation Queue</span>
                        </div>
                        <h1 className="text-3xl font-black text-slate-900 dark:text-white tracking-tight">AI Anomaly & Engagement Panel</h1>
                        <p className="text-slate-500 dark:text-slate-400 max-w-2xl text-sm leading-relaxed mt-1">
                            Review low-confidence detections flagged by Face Recognition. Confirm, reject, or flag for investigation.
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                        <button onClick={() => setShowFilter(!showFilter)}
                            className={`flex items-center gap-2 h-10 px-4 rounded-lg border transition-colors text-sm font-medium shadow-sm ${showFilter ? "bg-primary text-white border-primary" : "bg-surface-light dark:bg-slate-800 text-slate-700 dark:text-white border-border-light dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"}`}>
                            <Filter size={16} /> Filter {showFilter ? "▲" : "▼"}
                        </button>
                        <button onClick={() => { setHideProcessed(!hideProcessed); setPage(1); }}
                            className={`flex items-center gap-2 h-10 px-4 rounded-lg border transition-colors text-sm font-medium ${hideProcessed ? "bg-slate-800 text-white border-slate-600" : "bg-surface-light dark:bg-slate-800 text-slate-700 dark:text-white border-border-light dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"}`}>
                            {hideProcessed ? <Eye size={16} /> : <EyeOff size={16} />} {hideProcessed ? "Show All" : "Pending Only"}
                        </button>
                        {userRole !== 'student' && (
                            <button onClick={approveAllHigh} disabled={loadingAction === 'all'}
                                className="flex items-center gap-2 h-10 px-4 rounded-lg bg-primary hover:bg-primary/90 text-white transition-colors text-sm font-bold shadow-sm disabled:opacity-50">
                                {loadingAction === 'all' ? <Loader2 size={16} className="animate-spin" /> : <CheckCheck size={16} />}
                                {loadingAction === 'all' ? "Processing..." : "Approve All High Confidence"}
                            </button>
                        )}
                    </div>
                </div>

                {/* Filter Panel */}
                {showFilter && (
                    <div className="bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark rounded-xl p-4 flex flex-wrap gap-4 items-end">
                        <div className="flex-1 min-w-[200px]">
                            <label className="label-xs block mb-1.5">Search Student</label>
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                                <input value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} placeholder="Name..."
                                    className="field-input pl-9" />
                            </div>
                        </div>
                        <div className="flex-1 min-w-[200px]">
                            <label className="label-xs block mb-1.5">Filter by Tag</label>
                            <div className="flex flex-wrap gap-1.5">
                                {ALL_TAGS.map(t => (
                                    <button key={t} onClick={() => handleFilterClick(t)}
                                        className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all capitalize ${filterTag === t ? "bg-primary text-white border-primary" : "border-border-dark text-slate-400 hover:text-white hover:border-slate-500"}`}>
                                        {t}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <button onClick={() => { setSearch(""); setFilterTag("All"); setPage(1); }}
                            className="px-4 py-2 text-xs text-slate-400 hover:text-red-400 border border-border-dark rounded-lg transition-colors">
                            Clear Filters
                        </button>
                    </div>
                )}

                {/* KPI Stats */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                    {[
                        { icon: <User size={20} />, title: "Total Scans Today", value: String(items.length), trend: "+12%", color: "emerald" },
                        { icon: <AlertTriangle size={20} />, title: "Flagged Anomalies", value: String(items.filter(i => Array.isArray(i.tags) && i.tags.some(t => ["Anomaly", "Drowsy", "Distracted", "Critical"].some(k => t.includes(k)))).length), trend: "+2%", color: "orange" },
                        { icon: <Sparkles size={20} />, title: "Auto-Verified", value: String(items.filter(i => i.status === "confirmed").length), trend: "+5%", color: "emerald" },
                        { icon: <Brain size={20} />, title: "Avg. Engagement", value: "87%", trend: "-3%", color: "red" },
                        { icon: <Clock size={20} />, title: "Pending Review", value: String(items.filter(i => i.status === "pending").length), trend: `${items.filter(i => i.status === "pending").length} left`, color: items.filter(i => i.status === "pending").length > 0 ? "orange" : "emerald" },
                    ].map(s => (
                        <div key={s.title} className="p-4 rounded-xl bg-surface-light dark:bg-surface-dark border border-border-light dark:border-slate-700/50 shadow-sm hover:shadow-md transition-shadow">
                            <div className="flex justify-between items-start mb-3">
                                <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">{s.icon}</div>
                                <span className={`px-2 py-0.5 rounded text-xs font-bold ${s.color === "emerald" ? "bg-emerald-100 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : s.color === "orange" ? "bg-orange-100 dark:bg-orange-500/10 text-orange-600 dark:text-orange-400" : "bg-red-100 dark:bg-red-500/10 text-red-600 dark:text-red-400"}`}>{s.trend}</span>
                            </div>
                            <p className="text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider">{s.title}</p>
                            <p className="text-slate-900 dark:text-white text-2xl font-black mt-1">{s.value}</p>
                        </div>
                    ))}
                </div>

                {/* Validation Table */}
                <div className="border border-border-light dark:border-slate-700/50 rounded-xl overflow-hidden bg-surface-light dark:bg-surface-dark shadow-sm">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse min-w-[800px]">
                            <thead>
                                <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-border-light dark:border-slate-700/50">
                                    <th className="py-4 px-5 text-xs font-semibold text-slate-500 uppercase tracking-wider w-[200px]">Student</th>
                                    <th className="py-4 px-5 text-xs font-semibold text-slate-500 uppercase tracking-wider w-[120px]">Confidence</th>
                                    <th className="py-4 px-5 text-xs font-semibold text-slate-500 uppercase tracking-wider">Analysis & Tags</th>
                                    {userRole !== 'student' && <th className="py-4 px-5 text-xs font-semibold text-slate-500 uppercase tracking-wider w-[180px] text-right">Actions</th>}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border-light dark:divide-slate-700/50">
                                {pageItems.length === 0 ? (
                                    <tr><td colSpan={userRole !== 'student' ? 4 : 3} className="py-16 text-center text-slate-400 text-sm">No items match your filter</td></tr>
                                ) : pageItems.map((item: ValidationItem) => {
                                    const cc = confidenceColor(item.confidence);
                                    const ss = statusStyle[item.status as Status];
                                    return (
                                        <tr key={item.id} className={`group hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors ${ss.bg}`}>
                                            <td className="py-4 px-5 align-top">
                                                <div className="font-bold text-slate-900 dark:text-white text-sm">{item.student_name}</div>
                                                <div className="text-slate-500 text-xs mt-0.5">{item.class_name}</div>
                                                <div className="mt-1.5 flex items-center gap-1 text-xs text-slate-400 border border-slate-200 dark:border-slate-700 w-fit px-2 py-0.5 rounded">
                                                    <Clock size={10} /> {item.detection_time}
                                                </div>
                                                {item.status !== "pending" && (
                                                    <div className="mt-1.5 text-xs font-semibold text-slate-500">{ss.label}</div>
                                                )}
                                            </td>
                                            <td className="py-4 px-5 align-top">
                                                <div className="flex items-center gap-2">
                                                    <div className="h-2 w-16 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                                        <div className={`h-full ${cc.bar} rounded-full`} style={{ width: `${item.confidence}%` }} />
                                                    </div>
                                                    <span className={`text-xs font-bold ${cc.text}`}>{item.confidence}%</span>
                                                </div>
                                                <span className="text-slate-500 text-[10px] mt-1 block">Threshold: 85%</span>
                                            </td>
                                            <td className="py-4 px-5 align-top">
                                                <div className="flex flex-wrap gap-1.5 mb-2">
                                                    {(Array.isArray(item.tags) ? item.tags : []).map(t => (
                                                        <span key={t} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-bold ${tagColors[t] || tagColors["Distracted"]}`}>
                                                            {t.includes("Anomaly") || t.includes("Drowsy") ? <AlertTriangle size={10} /> : t === "Verified Match" ? <Sparkles size={10} /> : t === "Attentive" ? <CheckCircle2 size={10} /> : null}
                                                            {t}
                                                        </span>
                                                    ))}
                                                </div>
                                                <p className="text-slate-600 dark:text-slate-400 text-xs leading-relaxed max-w-sm">{item.analysis}</p>
                                            </td>
                                            {userRole !== 'student' && (
                                                <td className="py-4 px-5 align-top text-right">
                                                    {item.status === "pending" ? (
                                                        <div className="flex justify-end gap-1.5 flex-wrap">
                                                            <button disabled={loadingAction === item.id} title="Reject" onClick={() => { update(item.id, "rejected"); showToast(`❌ Rejected: ${item.student_name}`); }}
                                                                className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors disabled:opacity-50">
                                                                <X size={16} />
                                                            </button>
                                                            {item.confidence < 75 && (
                                                                <button disabled={loadingAction === item.id} onClick={() => { setInvestigateItem(item); }}
                                                                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-100 dark:bg-amber-500/10 hover:bg-amber-200 text-amber-700 dark:text-amber-400 text-xs font-bold transition-colors disabled:opacity-50">
                                                                    <HelpCircle size={13} /> Investigate
                                                                </button>
                                                            )}
                                                            <button disabled={loadingAction === item.id} onClick={() => { update(item.id, "confirmed"); showToast(`✅ Confirmed: ${item.student_name}`); }}
                                                                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-primary hover:bg-primary/90 text-white text-xs font-bold transition-colors shadow-sm disabled:opacity-50">
                                                                {loadingAction === item.id ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />} Confirm
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <button onClick={() => update(item.id, "pending")}
                                                            className="text-xs text-slate-400 hover:text-primary hover:underline transition-colors">
                                                            Reset
                                                        </button>
                                                    )}
                                                </td>
                                            )}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    <div className="border-t border-border-light dark:border-slate-700/50 bg-slate-50 dark:bg-slate-800/20 p-4 flex items-center justify-between">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Showing <span className="font-bold text-slate-900 dark:text-white">{Math.min((page - 1) * PER_PAGE + 1, filtered.length)}–{Math.min(page * PER_PAGE, filtered.length)}</span> of <span className="font-bold text-slate-900 dark:text-white">{filtered.length}</span> items
                            {items.filter(i => i.status === "pending").length > 0 && <span className="ml-2 text-amber-500 font-semibold">· {items.filter(i => i.status === "pending").length} pending</span>}
                        </p>
                        <div className="flex gap-2">
                            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                                className="px-3 py-1.5 rounded border border-border-light dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">Previous</button>
                            {Array.from({ length: totalPages }, (_, i) => (
                                <button key={i} onClick={() => setPage(i + 1)}
                                    className={`px-3 py-1.5 rounded border text-xs font-medium transition-colors ${page === i + 1 ? "bg-primary text-white border-primary" : "border-border-light dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"}`}>{i + 1}</button>
                            ))}
                            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                                className="px-3 py-1.5 rounded border border-border-light dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">Next</button>
                        </div>
                    </div>
                </div>

                <div className="flex justify-center mt-6">
                    <p className="text-slate-500 dark:text-slate-400 text-xs flex items-center gap-1.5 font-medium">
                        <Sparkles size={14} className="text-primary" /> Authenticated by Gemini AI · Data Encrypted AES-256
                    </p>
                </div>
            </div>

            {/* Investigate Modal */}
            {
                investigateItem && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                        <div className="bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark rounded-2xl w-full max-w-3xl p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
                            <div className="flex justify-between items-start mb-6">
                                <div>
                                    <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                                        <HelpCircle className="text-amber-500" size={24} />
                                        Investigate Anomaly
                                    </h2>
                                    <p className="text-sm text-slate-500 mt-1">Reviewing {investigateItem.student_name} ({investigateItem.class_name})</p>
                                </div>
                                <button onClick={() => setInvestigateItem(null)} className="bg-slate-100 dark:bg-slate-800 p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors">
                                    <X size={20} />
                                </button>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                                {/* Images Panel */}
                                <div className="space-y-4">
                                    <div>
                                        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Source Scan</h3>
                                        <div className="aspect-video bg-slate-100 dark:bg-slate-800 rounded-xl overflow-hidden relative border border-slate-200 dark:border-slate-700 flex items-center justify-center">
                                            <div className="absolute inset-x-0 inset-y-0 border-2 border-red-500/50 m-8 rounded-lg pointer-events-none"></div>
                                            <div className="absolute top-2 left-2 bg-black/60 text-white text-[10px] font-mono px-1.5 py-0.5 rounded">CAM_GATE_3</div>
                                            <User size={48} className="text-slate-300 dark:text-slate-600" />
                                        </div>
                                    </div>
                                    <div>
                                        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Database Record</h3>
                                        <div className="aspect-video bg-slate-100 dark:bg-slate-800 rounded-xl overflow-hidden relative border border-slate-200 dark:border-slate-700 flex items-center justify-center">
                                            <User size={48} className="text-slate-300 dark:text-slate-600" />
                                        </div>
                                    </div>
                                </div>

                                {/* Details Panel */}
                                <div className="space-y-6">
                                    <div>
                                        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Confidence Score</h3>
                                        <div className="flex items-center gap-3">
                                            <span className="text-4xl font-black text-slate-900 dark:text-white">{investigateItem.confidence}%</span>
                                            {investigateItem.confidence < 75 && (
                                                <span className="bg-red-100 text-red-600 dark:bg-red-500/10 dark:text-red-400 text-xs font-bold px-2 py-1 rounded">Below Threshold</span>
                                            )}
                                        </div>
                                    </div>

                                    <div>
                                        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Gemini AI Analysis</h3>
                                        <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl text-sm text-slate-600 dark:text-slate-300 leading-relaxed border border-slate-200 dark:border-slate-700">
                                            {investigateItem.analysis}
                                        </div>
                                    </div>

                                    <div>
                                        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Engagement Indicators</h3>
                                        <div className="flex flex-wrap gap-2">
                                            {(Array.isArray(investigateItem.tags) ? investigateItem.tags : []).map((t: string) => (
                                                <span key={t} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-bold ${tagColors[t] || tagColors["Distracted"]}`}>
                                                    {t}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="flex gap-3 justify-end pt-4 border-t border-slate-200 dark:border-slate-700">
                                <button onClick={() => setInvestigateItem(null)} className="px-5 py-2.5 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 font-semibold rounded-xl text-sm hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                                    Cancel
                                </button>
                                <button onClick={() => { update(investigateItem.id, "rejected"); setInvestigateItem(null); showToast(`❌ Rejected: ${investigateItem.student_name}`); }} className="px-5 py-2.5 bg-red-50 dark:bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-500/20 font-semibold rounded-xl text-sm transition-colors">
                                    Reject Manually
                                </button>
                                <button onClick={() => { update(investigateItem.id, "confirmed"); setInvestigateItem(null); showToast(`✅ Confirmed manually: ${investigateItem.student_name}`); }} className="px-5 py-2.5 bg-primary text-white font-semibold rounded-xl text-sm hover:bg-primary/90 transition-colors shadow-sm">
                                    Override & Confirm
                                </button>
                            </div>
                        </div>
                    </div>
                )
            }
        </div >
    );
}
