"use client";

import { useRouter } from "next/navigation";
import { getInsforgeClient, fetchFacultyStatus } from "@/utils/insforge/client";
import { Clock, ShieldAlert, LogOut, RefreshCcw, CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { useState } from "react";

export default function PendingApprovalPage() {
    const router = useRouter();
    const [status, setStatus] = useState<string | null>("pending");
    const [checking, setChecking] = useState(false);
    const insforge = getInsforgeClient();

    const handleLogout = async () => {
        await insforge.auth.signOut();
        router.push("/login");
    };

    const checkStatus = async () => {
        setChecking(true);
        try {
            const { data: sessionData } = await insforge.auth.getCurrentSession();
            const email = sessionData?.session?.user?.email;
            if (!email) { router.replace("/login"); return; }

            // Always fetch fresh from DB — no caching
            const latestStatus = await fetchFacultyStatus(email);
            setStatus(latestStatus);

            if (latestStatus === "approved") {
                // Short delay so the user sees the approved message before redirect
                setTimeout(() => router.replace("/faculty"), 1500);
            }
        } catch {
            // silently fail — user can retry
        } finally {
            setChecking(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#070a10] flex flex-col items-center justify-center p-6 text-white text-center">
            {/* Ambient glow */}
            <div className="fixed inset-0 pointer-events-none overflow-hidden">
                <div className="absolute top-[-20%] left-[30%] w-[50%] h-[60%] bg-amber-500/10 rounded-full blur-[140px]" />
            </div>

            <div className="relative z-10 max-w-md w-full">
                {/* Logo */}
                <div className="flex items-center justify-center gap-3 mb-12">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-lg shadow-amber-500/20">
                        <span className="material-symbols-outlined text-white text-[24px]">face</span>
                    </div>
                </div>

                {/* Card */}
                <div className="bg-[#0e1218] border border-white/10 rounded-3xl p-8 shadow-2xl relative overflow-hidden">
                    <div className={`absolute top-0 left-0 w-full h-1 bg-gradient-to-r ${
                        status === "approved" ? "from-emerald-500 to-green-600" :
                        status === "rejected" ? "from-red-500 to-rose-600" :
                        "from-amber-500 to-orange-600"
                    }`} />

                    <div className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6 ${
                        status === "approved" ? "bg-emerald-500/10" :
                        status === "rejected" ? "bg-red-500/10" :
                        "bg-amber-500/10"
                    }`}>
                        {status === "approved" ? (
                            <CheckCircle2 className="w-10 h-10 text-emerald-500" />
                        ) : status === "rejected" ? (
                            <XCircle className="w-10 h-10 text-red-500" />
                        ) : (
                            <Clock className="w-10 h-10 text-amber-500 animate-pulse" />
                        )}
                    </div>

                    {status === "approved" && (
                        <>
                            <h1 className="text-2xl font-black text-white mb-3">Account Approved!</h1>
                            <p className="text-slate-400 leading-relaxed mb-8">
                                Welcome to SmartAttend AI. Redirecting you to your dashboard...
                            </p>
                        </>
                    )}
                    {status === "rejected" && (
                        <>
                            <h1 className="text-2xl font-black text-white mb-3">Request Rejected</h1>
                            <p className="text-slate-400 leading-relaxed mb-8">
                                Your faculty registration request was rejected. Contact your institute administrator for further assistance.
                            </p>
                        </>
                    )}
                    {(status === "pending" || !status) && (
                        <>
                            <h1 className="text-2xl font-black text-white mb-3">Approval Pending</h1>
                            <p className="text-slate-400 leading-relaxed mb-8">
                                Your faculty account is waiting for Principal approval.
                                You will gain access once your institute administrator approves your request.
                            </p>
                        </>
                    )}

                    <div className="space-y-3">
                        {status !== "approved" && (
                            <button
                                onClick={checkStatus}
                                disabled={checking}
                                className="w-full flex items-center justify-center gap-2 py-3.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold rounded-xl transition-all shadow-lg shadow-amber-500/20"
                            >
                                {checking ? <Loader2 size={18} className="animate-spin" /> : <RefreshCcw size={18} />}
                                {checking ? "Checking..." : "Check Approval Status"}
                            </button>
                        )}

                        <button
                            onClick={handleLogout}
                            className="w-full flex items-center justify-center gap-2 py-3.5 bg-white/5 hover:bg-white/10 text-slate-300 font-semibold rounded-xl border border-white/10 transition-all"
                        >
                            <LogOut size={18} />
                            Log Out
                        </button>
                    </div>
                </div>

                <div className="mt-8 flex items-center justify-center gap-2 text-slate-500 text-sm">
                    <ShieldAlert size={14} />
                    <span>Contact your institute's Principal for faster approval</span>
                </div>
            </div>
        </div>
    );
}
