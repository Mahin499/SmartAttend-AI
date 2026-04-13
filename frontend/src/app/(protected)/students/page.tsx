"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import Webcam from "react-webcam";
import {
    Download, Plus, UserPlus, FolderArchive, ImagePlus,
    UploadCloud, Camera, CheckCircle2, XCircle, X,
    Loader2, RefreshCw, Search, Trash2, Pencil
} from "lucide-react";
import {
    fetchClasses, fetchStudentsByClass, enrollStudent,
    uploadStudentPhoto, updateStudentEncoding, markEncodingFailed,
    updateStudent, deleteStudent,
    Class, Student
} from "@/utils/insforge/client";
import { AI_ENROLL_ENDPOINT, AI_DETECT_ENDPOINT, AI_REFRESH_EMBEDDINGS_ENDPOINT } from "@/utils/ai/service";

export default function StudentsManagementPage() {
    // Classes & Students
    const [classes, setClasses] = useState<Class[]>([]);
    const [students, setStudents] = useState<Student[]>([]);
    const [selectedClassId, setSelectedClassId] = useState("");
    const [loadingStudents, setLoadingStudents] = useState(false);

    // Enrollment form
    const [fullName, setFullName] = useState("");
    const [regNumber, setRegNumber] = useState("");
    const [enrollClassId, setEnrollClassId] = useState("");
    const [photoFile, setPhotoFile] = useState<File | null>(null);
    const [photoPreview, setPhotoPreview] = useState<string | null>(null);
    const [useCamera, setUseCamera] = useState(false);
    const [isCameraReady, setIsCameraReady] = useState(false);
    const webcamRef = useRef<Webcam>(null);

    // State
    const [enrolling, setEnrolling] = useState(false);
    const [validatingFace, setValidatingFace] = useState(false);
    const [enrollMsg, setEnrollMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
    const [searchQuery, setSearchQuery] = useState("");

    // Edit student state
    const [editingStudent, setEditingStudent] = useState<Student | null>(null);
    const [editName, setEditName] = useState("");
    const [editReg, setEditReg] = useState("");
    const [editSaving, setEditSaving] = useState(false);
    const [editMsg, setEditMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

    // Delete student state
    const [deletingStudentId, setDeletingStudentId] = useState<string | null>(null);
    const [deletingStudent, setDeletingStudent] = useState(false);

    // Load classes on mount
    useEffect(() => {
        fetchClasses()
            .then((cls) => {
                setClasses(cls);
                if (cls.length > 0) {
                    setSelectedClassId(cls[0].id);
                    setEnrollClassId(cls[0].id);
                }
            })
            .catch(console.error);
    }, []);

    // Load students when class changes
    useEffect(() => {
        if (!selectedClassId) return;
        setLoadingStudents(true);
        fetchStudentsByClass(selectedClassId)
            .then(setStudents)
            .catch(console.error)
            .finally(() => setLoadingStudents(false));
    }, [selectedClassId]);

    const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setPhotoFile(file);
        setPhotoPreview(URL.createObjectURL(file));
        setUseCamera(false);
    };

    const captureFromCamera = useCallback(() => {
        const screenshot = webcamRef.current?.getScreenshot();
        if (!screenshot) return;
        setPhotoPreview(screenshot);
        // Convert base64 to File
        fetch(screenshot)
            .then(res => res.blob())
            .then(blob => {
                const file = new File([blob], "capture.jpg", { type: "image/jpeg" });
                setPhotoFile(file);
                setUseCamera(false);
            });
    }, [webcamRef]);

    const handleEnroll = async (e: React.FormEvent) => {
        e.preventDefault();
        setEnrollMsg(null);

        if (!fullName.trim() || !regNumber.trim() || !enrollClassId || !photoFile) {
            setEnrollMsg({ type: "error", text: "Please fill all fields and provide a student photo." });
            return;
        }

        setEnrolling(true);
        try {
            // ── STEP 0: Validate Face detection 
            setValidatingFace(true);
            const detectRes = await fetch(AI_DETECT_ENDPOINT, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ student_id: regNumber, image_base64: photoPreview })
            });
            const detectData = await detectRes.json();
            setValidatingFace(false);

            if (!detectData.success) {
                throw new Error(detectData.error || "Face validation failed. Please try a clearer photo.");
            }

            // ── STEP 1: Generate a temp student ID
            const tempId = `${regNumber.replace(/\s/g, "_")}_${Date.now()}`;

            // ── STEP 2: Upload photo to InsForge storage
            const targetClass = classes.find(c => c.id === enrollClassId);
            const photoUrl = await uploadStudentPhoto(tempId, targetClass?.name || enrollClassId, photoFile);

            // ── STEP 3: Send photo to Python AI service to compute face encoding
            const imgData = photoPreview || await new Promise<string>((res, rej) => {
                const reader = new FileReader();
                reader.onload = () => res(reader.result as string);
                reader.onerror = rej;
                reader.readAsDataURL(photoFile);
            });

            let encoding: any[] = [];
            try {
                const aiRes = await fetch(AI_ENROLL_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ student_id: tempId, image_base64: imgData }) }); 
                if (!aiRes.ok) {
                    throw new Error(`AI Service error: ${aiRes.status}`);
                }
                const data = await aiRes.json();
                if (data.encoding && Array.isArray(data.encoding) && data.encoding.length > 0) {
                    encoding = data.encoding;
                } else if (!data.success && data.error) {
                    throw new Error(data.error);
                } else {
                    throw new Error("AI Service did not return a valid face encoding. Please try again.");
                }
            } catch (aiErr: any) {
                throw new Error(`Face encoding failed: ${aiErr.message || "AI Service unreachable"}`);
            }

            if (!encoding || encoding.length === 0) {
                throw new Error("Failed to generate face encoding. Please ensure the photo shows a clear face.");
            }

            const newStudent = await enrollStudent({ name: fullName, register_number: regNumber, class_id: enrollClassId, photo_url: photoUrl, face_encoding: encoding });
            await fetch(AI_REFRESH_EMBEDDINGS_ENDPOINT, { method: "POST" });

            setEnrollMsg({
                type: "success",
                text: `✅ ${fullName} enrolled! Photo stored — AI engine will recognize at scan time.`
            });

            // Refresh student list
            if (enrollClassId === selectedClassId) {
                setStudents(prev => [newStudent, ...prev]);
            }

            // Reset form
            setFullName("");
            setRegNumber("");
            setPhotoFile(null);
            setPhotoPreview(null);

        } catch (err: any) {
            setEnrollMsg({ type: "error", text: err.message || "Enrollment failed. Please try again." });
        } finally {
            setEnrolling(false);
        }
    };

    // Re-encoding state
    const [reEncodingId, setReEncodingId] = useState<string | null>(null);
    const [reEncodeMsg, setReEncodeMsg] = useState<{ id: string; type: "success" | "error"; text: string } | null>(null);

    const recomputeEncoding = async (student: Student) => {
        if (!student.photo_url) {
            setReEncodeMsg({ id: student.id, type: "error", text: "No photo available. Please re-upload a photo first." });
            return;
        }
        setReEncodingId(student.id);
        setReEncodeMsg(null);
        try {
            const imgRes = await fetch(student.photo_url);
            if (!imgRes.ok) throw new Error("Failed to fetch student photo from storage.");
            const blob = await imgRes.blob();
            const base64 = await new Promise<string>((res) => {
                const reader = new FileReader();
                reader.onload = () => res(reader.result as string);
                reader.readAsDataURL(blob);
            });

            const aiRes = await fetch(AI_ENROLL_ENDPOINT, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ student_id: student.id, image_base64: base64 }),
            });

            if (aiRes.ok) {
                const data = await aiRes.json();
                if (data.success && data.encoding && Array.isArray(data.encoding)) {
                    await updateStudentEncoding(student.id, data.encoding);
                    await fetch(AI_REFRESH_EMBEDDINGS_ENDPOINT, { method: "POST" });
                    setStudents(prev => prev.map(s => s.id === student.id ? { ...s, face_encoding: data.encoding, encoding_status: 'done' as const } : s));
                    setReEncodeMsg({ id: student.id, type: "success", text: "Face encoding updated successfully!" });
                } else {
                    // Mark as failed in DB
                    await markEncodingFailed(student.id);
                    setStudents(prev => prev.map(s => s.id === student.id ? { ...s, encoding_status: 'failed' as const } : s));
                    setReEncodeMsg({ id: student.id, type: "error", text: data.error || "Encoding failed. Try a clearer photo." });
                }
            } else {
                await markEncodingFailed(student.id);
                setStudents(prev => prev.map(s => s.id === student.id ? { ...s, encoding_status: 'failed' as const } : s));
                setReEncodeMsg({ id: student.id, type: "error", text: "AI service error. Please try again later." });
            }
        } catch (err: any) {
            console.error("Re-encode failed:", err);
            setReEncodeMsg({ id: student.id, type: "error", text: err.message || "Re-encoding failed." });
        } finally {
            setReEncodingId(null);
            // Auto-clear message after 4 seconds
            setTimeout(() => setReEncodeMsg(null), 4000);
        }
    };

    const filteredStudents = students.filter(s =>
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.register_number.toLowerCase().includes(searchQuery.toLowerCase())
    );

    const selectedClass = classes.find(c => c.id === selectedClassId);

    return (
        <>
            <div className="flex-1 overflow-y-auto px-4 md:px-10 py-6 w-full bg-[#0d1117]">
                <div className="max-w-[1440px] mx-auto space-y-8">

                    {/* Header */}
                    <div className="flex flex-col gap-2">
                        <div className="flex flex-wrap gap-2 text-sm text-slate-500">
                            <Link href="/dashboard" className="hover:text-blue-400 transition-colors">Dashboard</Link>
                            <span>/</span>
                            <span className="text-white font-medium">Student Enrollment</span>
                        </div>
                        <div className="flex justify-between items-end flex-wrap gap-4">
                            <div>
                                <h1 className="text-3xl font-black text-white">Student Management</h1>
                                <p className="text-slate-400 mt-1">Enroll students with face photos — stored in InsForge and used for live AI recognition.</p>
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

                        {/* LEFT: Enrollment Form */}
                        <div className="lg:col-span-5">
                            <div className="bg-[#111418] border border-white/8 rounded-2xl p-6">
                                <div className="flex items-center gap-3 mb-6 pb-4 border-b border-white/8">
                                    <div className="bg-blue-500/10 p-2 rounded-lg text-blue-400">
                                        <UserPlus size={24} />
                                    </div>
                                    <div>
                                        <h3 className="text-lg font-bold text-white">Enroll Student</h3>
                                        <p className="text-xs text-slate-400">Upload photo → stored in class folder → face encoded for AI</p>
                                    </div>
                                </div>

                                {enrollMsg && (
                                    <div className={`mb-5 p-3 rounded-xl flex items-start gap-2 text-sm font-medium ${enrollMsg.type === "success" ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-400" : "bg-red-500/10 border border-red-500/20 text-red-400"}`}>
                                        {enrollMsg.type === "success" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" /> : <XCircle size={16} className="mt-0.5 shrink-0" />}
                                        {enrollMsg.text}
                                    </div>
                                )}

                                <form className="flex flex-col gap-4" onSubmit={handleEnroll}>
                                    {/* Name */}
                                    <label className="flex flex-col gap-1.5">
                                        <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Full Name</span>
                                        <input
                                            value={fullName} onChange={e => setFullName(e.target.value)}
                                            className="w-full rounded-xl border border-white/10 bg-white/5 text-white placeholder-slate-500 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/30 text-sm py-2.5 px-3 outline-none transition-all"
                                            placeholder="e.g. John Doe" type="text" required
                                        />
                                    </label>

                                    {/* Reg Number + Class */}
                                    <div className="grid grid-cols-2 gap-3">
                                        <label className="flex flex-col gap-1.5">
                                            <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Reg Number</span>
                                            <input
                                                value={regNumber} onChange={e => setRegNumber(e.target.value)}
                                                className="w-full rounded-xl border border-white/10 bg-white/5 text-white placeholder-slate-500 focus:border-blue-500/50 focus:ring-1 focus:ring-blue-500/30 text-sm py-2.5 px-3 outline-none transition-all"
                                                placeholder="CS-2024-001" type="text" required
                                            />
                                        </label>
                                        <label className="flex flex-col gap-1.5">
                                            <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Class</span>
                                            <select
                                                value={enrollClassId} onChange={e => setEnrollClassId(e.target.value)}
                                                className="w-full rounded-xl border border-white/10 bg-[#1a1f2e] text-white focus:border-blue-500/50 text-sm py-2.5 px-3 outline-none"
                                            >
                                                {classes.map(c => (
                                                    <option key={c.id} value={c.id}>{c.name}</option>
                                                ))}
                                            </select>
                                        </label>
                                    </div>

                                    {/* Photo Upload Area */}
                                    <div className="flex flex-col gap-2">
                                        <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Student Photo</span>

                                        {/* Toggle: upload vs webcam */}
                                        <div className="flex gap-2 mb-1">
                                            <button type="button" onClick={() => setUseCamera(false)}
                                                className={`flex-1 py-1.5 text-xs font-bold rounded-lg border transition-all ${!useCamera ? "bg-blue-600 border-blue-600 text-white" : "border-white/10 text-slate-400 hover:text-white"}`}>
                                                <UploadCloud className="inline w-3 h-3 mr-1" /> Upload
                                            </button>
                                            <button type="button" onClick={() => setUseCamera(true)}
                                                className={`flex-1 py-1.5 text-xs font-bold rounded-lg border transition-all ${useCamera ? "bg-blue-600 border-blue-600 text-white" : "border-white/10 text-slate-400 hover:text-white"}`}>
                                                <Camera className="inline w-3 h-3 mr-1" /> Webcam
                                            </button>
                                        </div>

                                        {useCamera ? (
                                            <div className="rounded-xl overflow-hidden border border-white/10 relative">
                                                <Webcam
                                                    ref={webcamRef}
                                                    audio={false}
                                                    screenshotFormat="image/jpeg"
                                                    className="w-full aspect-video object-cover"
                                                    onUserMedia={() => setIsCameraReady(true)}
                                                    mirrored
                                                />
                                                {isCameraReady && (
                                                    <button
                                                        type="button"
                                                        onClick={captureFromCamera}
                                                        className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-4 py-2 rounded-full shadow-lg"
                                                    >
                                                        <Camera size={14} /> Capture Photo
                                                    </button>
                                                )}
                                            </div>
                                        ) : (
                                            <label className="relative group border-2 border-dashed border-white/10 hover:border-blue-500/50 rounded-xl bg-white/3 p-6 transition-all cursor-pointer flex flex-col items-center justify-center gap-3">
                                                {photoPreview ? (
                                                    <div className="relative w-full">
                                                        <img src={photoPreview} alt="Preview" className="w-full h-40 object-cover rounded-lg" />
                                                        <div className="absolute top-2 right-2 bg-emerald-500 text-white rounded-full p-1">
                                                            <CheckCircle2 size={14} />
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <>
                                                        <div className="bg-blue-500/10 p-3 rounded-full group-hover:scale-110 transition-transform">
                                                            <ImagePlus className="text-blue-400" size={24} />
                                                        </div>
                                                        <div className="text-center">
                                                            <p className="text-sm font-medium text-white">Click or drag photo here</p>
                                                            <p className="text-xs text-slate-500 mt-1">Supports JPG, PNG (Max 5MB)</p>
                                                        </div>
                                                    </>
                                                )}
                                                <input type="file" accept="image/*" className="hidden" onChange={handlePhotoFileChange} />
                                            </label>
                                        )}

                                        {photoPreview && !useCamera && (
                                            <button type="button" onClick={() => { setPhotoPreview(null); setPhotoFile(null); }}
                                                className="text-xs text-red-400 hover:text-red-300 transition-colors self-end">
                                                Remove photo
                                            </button>
                                        )}
                                    </div>

                                    {/* Storage path info */}
                                    {enrollClassId && (
                                        <div className="flex items-center gap-2 p-2.5 rounded-lg bg-blue-500/5 border border-blue-500/10 text-xs text-slate-400">
                                            <FolderArchive size={12} className="text-blue-400 shrink-0" />
                                            <span>Stored at: <code className="text-blue-300">student-photos/class/{classes.find(c => c.id === enrollClassId)?.name || enrollClassId}/...</code></span>
                                        </div>
                                    )}

                                    <button
                                        type="submit"
                                        disabled={enrolling || validatingFace}
                                        className="mt-2 w-full bg-gradient-to-r from-blue-600 to-violet-600 hover:opacity-90 text-white font-bold py-3 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                                    >
                                        {enrolling || validatingFace ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
                                        {validatingFace ? "Validating Face..." : enrolling ? "Enrolling..." : "Enroll Student"}
                                    </button>
                                </form>
                            </div>
                        </div>

                        {/* RIGHT: Student List */}
                        <div className="lg:col-span-7 flex flex-col gap-6">
                            {/* Class selector + search */}
                            <div className="bg-[#111418] border border-white/8 rounded-2xl p-4 flex flex-wrap gap-3 items-center">
                                <select
                                    value={selectedClassId}
                                    onChange={e => setSelectedClassId(e.target.value)}
                                    className="rounded-xl border border-white/10 bg-[#1a1f2e] text-white text-sm py-2 px-3 outline-none min-w-[150px]"
                                >
                                    {classes.map(c => (
                                        <option key={c.id} value={c.id}>{c.name} — {c.department}</option>
                                    ))}
                                </select>
                                <div className="relative flex-1 min-w-[150px]">
                                    <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                                    <input
                                        value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                                        className="w-full rounded-xl border border-white/10 bg-white/5 text-white placeholder-slate-500 text-sm py-2 pl-8 pr-3 outline-none"
                                        placeholder="Search by name or reg..."
                                    />
                                </div>
                                <button onClick={() => { if (selectedClassId) setLoadingStudents(true); fetchStudentsByClass(selectedClassId).then(setStudents).finally(() => setLoadingStudents(false)); }}
                                    className="p-2 rounded-xl border border-white/10 text-slate-400 hover:text-white transition-colors">
                                    <RefreshCw size={16} />
                                </button>
                            </div>

                            {/* Student Table */}
                            <div className="bg-[#111418] border border-white/8 rounded-2xl overflow-hidden flex-1">
                                <div className="p-4 border-b border-white/8 flex justify-between items-center">
                                    <h3 className="font-bold text-white text-sm">
                                        {selectedClass?.name} — {filteredStudents.length} student{filteredStudents.length !== 1 ? "s" : ""}
                                    </h3>
                                    {loadingStudents && <Loader2 size={16} className="animate-spin text-slate-400" />}
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm text-left">
                                        <thead className="text-xs text-slate-500 uppercase bg-white/3 border-b border-white/8">
                                            <tr>
                                                <th className="px-4 py-3 font-semibold">Student</th>
                                                <th className="px-4 py-3 font-semibold">Photo</th>
                                                <th className="px-4 py-3 font-semibold">Face Encoding</th>
                                                <th className="px-4 py-3 font-semibold text-right">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-white/5">
                                            {filteredStudents.length === 0 ? (
                                                <tr>
                                                    <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                                                        {loadingStudents ? "Loading..." : "No students enrolled in this class yet."}
                                                    </td>
                                                </tr>
                                            ) : filteredStudents.map(student => (
                                                <tr key={student.id} className="hover:bg-white/3 transition-colors">
                                                    <td className="px-4 py-3">
                                                        <div className="flex items-center gap-3">
                                                            {student.photo_url ? (
                                                                <img
                                                                    src={student.photo_url}
                                                                    alt={student.name}
                                                                    className="w-9 h-9 rounded-full object-cover border border-white/10"
                                                                />
                                                            ) : (
                                                                <div className="w-9 h-9 rounded-full bg-slate-700 flex items-center justify-center text-xs font-bold text-slate-400">
                                                                    {student.name.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()}
                                                                </div>
                                                            )}
                                                            <div>
                                                                <div className="font-medium text-white">{student.name}</div>
                                                                <div className="text-xs text-slate-500">{student.register_number}</div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        {student.photo_url ? (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                                                <CheckCircle2 size={10} /> Stored
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-500/10 text-red-400 border border-red-500/20">
                                                                <XCircle size={10} /> Missing
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        {(() => {
                                                            const status = student.encoding_status || (student.face_encoding && (student.face_encoding as any[]).length > 0 ? 'done' : 'pending');
                                                            if (status === 'done' && student.face_encoding) {
                                                                return (
                                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                                                        <CheckCircle2 size={10} /> Done ({(student.face_encoding as any[]).length}D)
                                                                    </span>
                                                                );
                                                            } else if (status === 'failed') {
                                                                return (
                                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-500/10 text-red-400 border border-red-500/20">
                                                                        <XCircle size={10} /> Failed
                                                                    </span>
                                                                );
                                                            } else {
                                                                return (
                                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20 animate-pulse">
                                                                        Pending
                                                                    </span>
                                                                );
                                                            }
                                                        })()}
                                                        {reEncodeMsg && reEncodeMsg.id === student.id && (
                                                            <div className={`mt-1 text-[10px] font-medium ${reEncodeMsg.type === 'success' ? 'text-emerald-400' : 'text-red-400'}`}>
                                                                {reEncodeMsg.text}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 text-right">
                                                        <div className="flex items-center justify-end gap-2">
                                                            {/* Re-encode */}
                                                            <button
                                                                onClick={() => {
                                                                    if (confirm(`Re-generate face encoding for ${student.name}? This uses the existing photo.`)) {
                                                                        recomputeEncoding(student);
                                                                    }
                                                                }}
                                                                title="Re-generate face encoding"
                                                                disabled={reEncodingId === student.id}
                                                                className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors disabled:opacity-50"
                                                            >
                                                                {reEncodingId === student.id ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                                                            </button>
                                                            {/* Edit */}
                                                            <button
                                                                onClick={() => { setEditingStudent(student); setEditName(student.name); setEditReg(student.register_number); setEditMsg(null); }}
                                                                title="Edit student"
                                                                className="p-1.5 rounded-lg text-slate-400 hover:text-blue-400 hover:bg-blue-500/10 transition-colors"
                                                            >
                                                                <Pencil size={14} />
                                                            </button>
                                                            {/* Delete */}
                                                            <button
                                                                onClick={() => setDeletingStudentId(student.id)}
                                                                title="Delete student"
                                                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                                                            >
                                                                <Trash2 size={14} />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* ── Edit Student Modal ── */}
            {
                editingStudent && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                        <div className="bg-[#111418] border border-white/10 rounded-2xl w-full max-w-md p-6 shadow-2xl">
                            <div className="flex justify-between items-center mb-5">
                                <h2 className="text-lg font-bold text-white">Edit Student</h2>
                                <button onClick={() => setEditingStudent(null)} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors">
                                    <X size={18} />
                                </button>
                            </div>
                            {editMsg && (
                                <div className={`mb-4 p-3 rounded-xl flex items-center gap-2 text-sm font-medium ${editMsg!.type === "success" ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-400" : "bg-red-500/10 border border-red-500/20 text-red-400"}`}>
                                    {editMsg!.type === "success" ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                                    {editMsg!.text}
                                </div>
                            )}
                            <div className="space-y-4">
                                <label className="block">
                                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Full Name</span>
                                    <input type="text" value={editName} onChange={e => setEditName(e.target.value)}
                                        className="mt-1.5 w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 text-sm" />
                                </label>
                                <label className="block">
                                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Register Number</span>
                                    <input type="text" value={editReg} onChange={e => setEditReg(e.target.value)}
                                        className="mt-1.5 w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 text-sm" />
                                </label>
                                <div className="flex gap-3 pt-2">
                                    <button onClick={() => setEditingStudent(null)} className="flex-1 py-2.5 rounded-xl border border-white/10 text-slate-400 hover:text-white hover:bg-white/5 text-sm font-semibold transition-colors">
                                        Cancel
                                    </button>
                                    <button
                                        onClick={async () => {
                                            if (!editName.trim()) return;
                                            setEditSaving(true); setEditMsg(null);
                                            try {
                                                await updateStudent(editingStudent!.id, { name: editName.trim(), register_number: editReg.trim() });
                                                setStudents(prev => prev.map(s => s.id === editingStudent!.id ? { ...s, name: editName.trim(), register_number: editReg.trim() } : s));
                                                setEditMsg({ type: "success", text: "✅ Student updated!" });
                                                setTimeout(() => setEditingStudent(null), 800);
                                            } catch (e: any) {
                                                setEditMsg({ type: "error", text: e.message || "Failed to update." });
                                            } finally { setEditSaving(false); }
                                        }}
                                        disabled={editSaving}
                                        className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                                    >
                                        {editSaving ? <Loader2 size={14} className="animate-spin" /> : null}
                                        {editSaving ? "Saving..." : "Save Changes"}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )
            }

            {/* ── Delete Student Confirmation ── */}
            {
                deletingStudentId && (
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                        <div className="bg-[#111418] border border-red-500/30 rounded-2xl w-full max-w-sm p-6 shadow-2xl text-center">
                            <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4">
                                <Trash2 className="text-red-400" size={22} />
                            </div>
                            <h3 className="text-lg font-bold text-white mb-2">Delete Student?</h3>
                            <p className="text-slate-400 text-sm mb-6">This will permanently delete the student record. Attendance records are not affected.</p>
                            <div className="flex gap-3">
                                <button onClick={() => setDeletingStudentId(null)} className="flex-1 py-2.5 rounded-xl border border-white/10 text-slate-400 hover:text-white hover:bg-white/5 text-sm font-semibold transition-colors">
                                    Cancel
                                </button>
                                <button
                                    onClick={async () => {
                                        setDeletingStudent(true);
                                        try {
                                            await deleteStudent(deletingStudentId as string);
                                            setStudents(prev => prev.filter(s => s.id !== deletingStudentId));
                                            setDeletingStudentId(null);
                                        } catch (e: any) {
                                            alert(e.message || "Failed to delete.");
                                        } finally { setDeletingStudent(false); }
                                    }}
                                    disabled={deletingStudent}
                                    className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                                >
                                    {deletingStudent ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                                    {deletingStudent ? "Deleting..." : "Delete"}
                                </button>
                            </div>
                        </div>
                    </div>
                )
            }
        </>
    );
}

