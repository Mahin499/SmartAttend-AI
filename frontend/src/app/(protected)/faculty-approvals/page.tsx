"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
    Users, CheckCircle2, XCircle, Loader2, AlertCircle, Filter,
    Search, Mail, Calendar, ShieldCheck
} from "lucide-react";

interface FacultyApproval {
    id: string;
    faculty_name: string;
    faculty_email: string;
    department: string | null;
    subject: string | null;
    status: string;
    note: string | null;
    submitted_at: string;
}

const statusColors: Record<string, string> = {
    pending: "bg-amber-500/10 border-amber-500/20 text-amber-400",
    approved: "bg-emerald-500/10 border-emerald-500/20 text-emerald-400",
    rejected: "bg-red-500/10 border-red-500/20 text-red-400",
};

export default function FacultyApprovalsPage() {
    const [approvals, setApprovals] = useState<FacultyApproval[]>([]);
    const [loading, setLoading] = useState(true);
    const [updatingId, setUpdatingId] = useState<string | null>(null);
    const [filterStatus, setFilterStatus] = useState<"all" | "pending" | "approved" | "rejected">("pending");
    const [searchTerm, setSearchTerm] = useState("");

    useEffect(() => {
        fetchApprovals();
    }, []);

    const fetchApprovals = async () => {
        setLoading(true);
        try {
            const r = await fetch('/api/faculty-approvals');
            const data = await r.json();
            setApprovals(Array.isArray(data) ? data : []);
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const updateStatus = async (id: string, status: "approved" | "rejected" | "pending") => {
        setUpdatingId(id);
        try {
            await fetch('/api/faculty-approvals', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id, status }),
            });
            setApprovals(prev => prev.map(a => a.id === id ? { ...a, status } : a));
        } catch (err) {
            console.error('Failed to update status:', err);
        } finally {
            setUpdatingId(null);
        }
    };

    const filtered = approvals.filter(a => {
        const matchesStatus = filterStatus === "all" || a.status === filterStatus;
        const matchesSearch = a.faculty_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            a.faculty_email.toLowerCase().includes(searchTerm.toLowerCase());
        return matchesStatus && matchesSearch;
    });

    const pendingCount = approvals.filter(a => a.status === "pending").length;

    return (
        <div className="flex-1 overflow-y-auto p-4 md:p-8 w-full bg-[#0d1117]">
            <div className="max-w-6xl mx-auto space-y-6">

                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-black text-white flex items-center gap-3">
                            <ShieldCheck className="text-primary" />
                            Faculty Access Approvals
                        </h1>
                        <p className="text-slate-400 text-sm mt-1">Review and manage registration requests from your institute faculty</p>
                    </div>
                    <div className="flex items-center gap-2 px-4 py-2 bg-amber-500/10 border border-amber-500/20 rounded-xl">
                        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                        <span className="text-amber-400 text-sm font-bold">{pendingCount} Requests Pending</span>
                    </div>
                </div>

                {/* Filters & Search */}
                <div className="bg-[#161b22] border border-white/10 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-2 bg-[#0d1117] border border-white/10 rounded-xl px-4 py-2 w-full md:w-96 focus-within:ring-2 focus-within:ring-primary/40 transition-all">
                        <Search size={18} className="text-slate-500" />
                        <input
                            type="text"
                            placeholder="Search by name or email..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="bg-transparent border-none text-white text-sm focus:outline-none w-full"
                        />
                    </div>
                    <div className="flex items-center gap-1.5 p-1 bg-[#0d1117] rounded-xl border border-white/10">
                        {(["pending", "approved", "rejected", "all"] as const).map(s => (
                            <button
                                key={s}
                                onClick={() => setFilterStatus(s)}
                                className={`px-4 py-1.5 rounded-lg text-xs font-bold capitalize transition-all ${filterStatus === s ? "bg-primary text-white" : "text-slate-500 hover:text-slate-300"}`}
                            >
                                {s}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Approvals Table/List */}
                <div className="bg-[#161b22] border border-white/10 rounded-2xl overflow-hidden shadow-xl">
                    {loading ? (
                        <div className="flex flex-col items-center justify-center py-20 gap-4">
                            <Loader2 className="animate-spin text-primary" size={32} />
                            <p className="text-slate-500 text-sm">Loading requests...</p>
                        </div>
                    ) : filtered.length === 0 ? (
                        <div className="text-center py-20 px-6">
                            <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mx-auto mb-4 border border-white/5">
                                <CheckCircle2 size={32} className="text-slate-600" />
                            </div>
                            <h3 className="text-white font-bold">No requests found</h3>
                            <p className="text-slate-500 text-sm mt-1">
                                {searchTerm ? "Try adjusting your search terms" : `Everything is clear! No ${filterStatus !== 'all' ? filterStatus : ''} requests at the moment.`}
                            </p>
                        </div>
                    ) : (
                        <div className="divide-y divide-white/5">
                            {filtered.map(a => (
                                <div key={a.id} className="p-6 hover:bg-white/[0.02] transition-colors group">
                                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                                        <div className="flex items-start gap-4">
                                            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-slate-700 to-slate-800 flex items-center justify-center text-white font-black shrink-0 shadow-lg border border-white/10 group-hover:scale-105 transition-transform">
                                                {a.faculty_name.charAt(0)}
                                            </div>
                                            <div>
                                                <div className="flex items-center gap-3">
                                                    <h3 className="font-bold text-white tracking-wide">{a.faculty_name}</h3>
                                                    <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-tighter ${statusColors[a.status]}`}>
                                                        {a.status}
                                                    </span>
                                                </div>
                                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-xs text-slate-400">
                                                    <span className="flex items-center gap-1.5"><Mail size={12} /> {a.faculty_email}</span>
                                                    {a.department && <span className="flex items-center gap-1.5"><Users size={12} /> {a.department}</span>}
                                                    <span className="flex items-center gap-1.5"><Calendar size={12} /> {new Date(a.submitted_at).toLocaleDateString()}</span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-3">
                                            {a.status === "pending" && (
                                                <>
                                                    <button
                                                        onClick={() => updateStatus(a.id, "approved")}
                                                        disabled={updatingId === a.id}
                                                        className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-xl transition-all shadow-lg shadow-emerald-600/20 disabled:opacity-50"
                                                    >
                                                        {updatingId === a.id ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                                                        APPROVE
                                                    </button>
                                                    <button
                                                        onClick={() => updateStatus(a.id, "rejected")}
                                                        disabled={updatingId === a.id}
                                                        className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black rounded-xl transition-all shadow-lg shadow-red-600/20 disabled:opacity-50"
                                                    >
                                                        {updatingId === a.id ? <Loader2 size={14} className="animate-spin" /> : <XCircle size={14} />}
                                                        REJECT
                                                    </button>
                                                </>
                                            )}
                                            {a.status !== "pending" && (
                                                <button
                                                    onClick={() => updateStatus(a.id, "pending")}
                                                    disabled={updatingId === a.id}
                                                    className="flex items-center gap-2 text-xs font-bold text-slate-500 hover:text-amber-400 transition-colors"
                                                >
                                                    <AlertCircle size={14} />
                                                    Revert to Pending
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="flex items-center justify-center py-4">
                    <p className="text-slate-600 text-[10px] font-medium uppercase tracking-widest">
                        End of Requests List
                    </p>
                </div>
            </div>
        </div>
    );
}
