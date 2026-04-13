import { createClient } from '@insforge/sdk';

const INSFORGE_BASE_URL = process.env.NEXT_PUBLIC_INSFORGE_BASE_URL || '';
const INSFORGE_ANON_KEY = process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY || '';
const PHOTO_BUCKET = 'photos';

// Singleton for client-side use
let _client: ReturnType<typeof createClient> | null = null;

export function getInsforgeClient() {
    if (!_client) {
        _client = createClient({
            baseUrl: INSFORGE_BASE_URL,
            anonKey: INSFORGE_ANON_KEY,
        });
    }
    return _client;
}

function mapClassRow(row: any): Class {
    return {
        id: row.id,
        name: row.class_name ?? row.name ?? 'Unnamed Class',
        department: row.department ?? '',
        section: row.semester ?? row.section ?? null,
        faculty_id: row.faculty_id ?? null,
    };
}

function mapStudentRow(row: any): Student {
    let faceEncoding = row.face_encoding;
    if (typeof faceEncoding === 'string') {
        try {
            faceEncoding = JSON.parse(faceEncoding);
        } catch {
            faceEncoding = null;
        }
    }

    // Derive encoding_status from DB field or infer from face_encoding
    let encodingStatus: 'pending' | 'done' | 'failed' = row.encoding_status ?? 'pending';
    if (!row.encoding_status) {
        if (Array.isArray(faceEncoding) && faceEncoding.length > 0) {
            encodingStatus = 'done';
        } else if (faceEncoding === null && row.photo_url) {
            // Has photo but no encoding - likely failed or pending
            encodingStatus = 'pending';
        }
    }

    return {
        id: row.id,
        name: row.name,
        register_number: row.register_number,
        class_id: row.class_id ?? null,
        photo_url: row.photo_url ?? null,
        face_encoding: Array.isArray(faceEncoding) ? faceEncoding : null,
        encoding_status: encodingStatus,
        enrolled_at: row.created_at ?? row.enrolled_at ?? new Date().toISOString(),
    };
}

export async function getCurrentInstituteId(client: ReturnType<typeof createClient>): Promise<string | null> {
    try {
        const { data } = await client.auth.getCurrentSession();
        const userId = (data?.session?.user as any)?.id;
        if (!userId) return null;

        const { data: profile, error } = await (client as any).database
            .from('users')
            .select('institute_id')
            .eq('id', userId)
            .single();

        if (error) return null;
        return profile?.institute_id ?? null;
    } catch {
        return null;
    }
}

// ─── Student photo storage helpers ───────────────────────────────────────────

/**
 * Upload a student photo to InsForge storage under class/<className>/<filename>.
 * Returns the public URL of the uploaded file.
 */
export async function uploadStudentPhoto(
    studentId: string,
    className: string,
    file: File
): Promise<string> {
    const client = getInsforgeClient();
    const ext = file.name.split('.').pop() || 'jpg';
    const path = `class/${className}/${studentId}_${Date.now()}.${ext}`;

    const { data, error } = await (client as any).storage
        .from(PHOTO_BUCKET)
        .upload(path, file);

    if (error) throw new Error(`Upload failed: ${error.message}`);
    if (!data?.url) throw new Error("Upload succeeded but no URL returned");

    return data.url as string;
}

// ─── DB helpers ──────────────────────────────────────────────────────────────

export interface Student {
    id: string;
    name: string;
    register_number: string;
    class_id: string | null;
    photo_url: string | null;
    face_encoding: number[] | null;
    encoding_status: 'pending' | 'done' | 'failed';
    enrolled_at: string;
}

export interface Class {
    id: string;
    name: string;
    department: string;
    section: string | null;
    faculty_id: string | null;
}

export async function fetchClasses(): Promise<Class[]> {
    const client = getInsforgeClient();
    const { data, error } = await (client as any).database
        .from('classes')
        .select('*');
    if (error) throw error;
    const classes: Class[] = (data || []).map(mapClassRow);
    return classes.sort((a: Class, b: Class) => a.name.localeCompare(b.name));
}

export async function fetchStudentsByClass(classId: string): Promise<Student[]> {
    const client = getInsforgeClient();
    const { data, error } = await (client as any).database
        .from('students')
        .select('*')
        .eq('class_id', classId);
    if (error) throw error;
    return (data || []).map(mapStudentRow);
}

export async function enrollStudent(params: {
    name: string;
    register_number: string;
    class_id: string;
    photo_url: string;
    face_encoding: number[];
}): Promise<Student> {
    const client = getInsforgeClient();
    const instituteId = await getCurrentInstituteId(client);
    const hasEncoding = Array.isArray(params.face_encoding) && params.face_encoding.length > 0;
    const payload: Record<string, unknown> = {
        ...params,
        encoding_status: hasEncoding ? 'done' : 'pending',
    };
    if (instituteId) {
        payload.institute_id = instituteId;
    }

    const { data, error } = await (client as any).database
        .from('students')
        .insert([payload])
        .select()
        .single();
    if (error) throw error;
    return mapStudentRow(data);
}

export async function updateStudentEncoding(studentId: string, face_encoding: number[]): Promise<void> {
    const client = getInsforgeClient();
    const hasEncoding = Array.isArray(face_encoding) && face_encoding.length > 0;
    const { error } = await (client as any).database
        .from('students')
        .update({
            face_encoding,
            encoding_status: hasEncoding ? 'done' : 'failed',
        })
        .eq('id', studentId);
    if (error) throw error;
}

/** Mark a student's encoding as failed in the database */
export async function markEncodingFailed(studentId: string): Promise<void> {
    const client = getInsforgeClient();
    const { error } = await (client as any).database
        .from('students')
        .update({ encoding_status: 'failed' })
        .eq('id', studentId);
    if (error) throw error;
}

export async function updateStudent(studentId: string, params: Partial<Pick<Student, 'name' | 'register_number' | 'class_id'>>): Promise<void> {
    const client = getInsforgeClient();
    const { error } = await (client as any).database
        .from('students')
        .update(params)
        .eq('id', studentId);
    if (error) throw error;
}

export async function deleteStudent(studentId: string): Promise<void> {
    const client = getInsforgeClient();
    const { error } = await (client as any).database
        .from('students')
        .delete()
        .eq('id', studentId);
    if (error) throw error;
}

export async function markAttendance(params: {
    student_id: string;
    class_id: string;
    period?: string;
    subject?: string;
    confidence?: number;
    attention_status?: string;
    sleep_score?: number;
}): Promise<void> {
    const client = getInsforgeClient();
    const { error } = await (client as any).database
        .from('attendance')
        .upsert([{
            student_id: params.student_id,
            class_id: params.class_id,
            period_number: params.period ?? 'LIVE_SESSION',
            status: 'Present',
            confidence_score: params.confidence ?? null,
            attention_status: params.attention_status ?? null,
            sleep_confidence_score: params.sleep_score ?? null,
            marked_time: new Date().toISOString(),
            date: new Date().toISOString().split('T')[0],
        }], { onConflict: 'student_id,date,period_number' });
    if (error) throw error;
}

export async function createClass(params: { name: string; department: string; section?: string; faculty_id?: string }): Promise<Class> {
    const client = getInsforgeClient();
    const instituteId = await getCurrentInstituteId(client);
    const payload: Record<string, unknown> = {
        class_name: params.name,
        department: params.department,
        semester: params.section ?? null,
        faculty_id: params.faculty_id ?? null,
    };
    if (instituteId) {
        payload.institute_id = instituteId;
    }

    const { data, error } = await (client as any).database
        .from('classes')
        .insert([payload])
        .select()
        .single();
    if (error) throw error;
    return mapClassRow(data);
}

export async function updateClass(classId: string, params: Partial<Pick<Class, 'name' | 'department' | 'section' | 'faculty_id'>>): Promise<void> {
    const client = getInsforgeClient();
    const payload: Record<string, unknown> = {};
    if (params.name !== undefined) payload.class_name = params.name;
    if (params.department !== undefined) payload.department = params.department;
    if (params.section !== undefined) payload.semester = params.section;
    if (params.faculty_id !== undefined) payload.faculty_id = params.faculty_id;

    const { error } = await (client as any).database
        .from('classes')
        .update(payload)
        .eq('id', classId);
    if (error) throw error;
}

export async function fetchApprovedFaculty(): Promise<{ id: string; faculty_name: string }[]> {
    const client = getInsforgeClient();
    const { data, error } = await (client as any).database
        .from('faculty_approvals')
        .select('id, faculty_name')
        .eq('status', 'approved')
        .order('faculty_name');
    if (error) throw error;
    return data || [];
}

export async function deleteClass(classId: string): Promise<void> {
    const client = getInsforgeClient();
    const { error } = await (client as any).database
        .from('classes')
        .delete()
        .eq('id', classId);
    if (error) throw error;
}

// ─── Staff photo storage helpers ───────────────────────────────────────────

/**
 * Upload a staff photo to InsForge storage under staff/<filename>.
 * Returns the public URL of the uploaded file.
 */
export async function uploadStaffPhoto(
    userId: string,
    file: File
): Promise<string> {
    const client = getInsforgeClient();
    const ext = file.name.split('.').pop() || 'jpg';
    const path = `staff/${userId}_${Date.now()}.${ext}`;

    const { data, error } = await (client as any).storage
        .from(PHOTO_BUCKET)
        .upload(path, file);

    if (error) throw new Error(`Upload failed: ${error.message}`);
    if (!data?.url) throw new Error("Upload succeeded but no URL returned");

    return data.url as string;
}

// ─── Institute helpers ────────────────────────────────────────────────────────

export interface Institute {
    id: string;
    institute_name: string;
}

export async function fetchInstitutes(): Promise<Institute[]> {
    const client = getInsforgeClient();
    const { data, error } = await (client as any).database
        .from('institutes')
        .select('id, institute_name')
        .order('institute_name');
    if (error) throw error;
    return (data || []) as Institute[];
}

export async function insertInstitute(params: {
    institute_name: string;
    principal_name?: string;
    principal_email?: string;
    profile_photo_url?: string;
    face_encoding?: number[];
}): Promise<void> {
    const client = getInsforgeClient();
    const { error } = await (client as any).database
        .from('institutes')
        .insert([params]);
    if (error) throw error;
}

export async function isPrincipalEmail(email: string): Promise<boolean> {
    const client = getInsforgeClient();
    const { data } = await (client as any).database
        .from('institutes')
        .select('id')
        .eq('principal_email', email)
        .limit(1);
    return !!(data && data.length > 0);
}

export async function fetchFacultyStatus(email: string): Promise<string | null> {
    const client = getInsforgeClient();
    const { data, error } = await (client as any).database
        .from('faculty_approvals')
        .select('status')
        .eq('faculty_email', email)
        .order('submitted_at', { ascending: false })
        .limit(1);

    if (error) return null;
    return data?.[0]?.status || null;
}

export async function insertFacultyApproval(params: {
    faculty_name: string;
    faculty_email: string;
    institute_id?: string | null;
    profile_photo_url?: string;
    face_encoding?: number[];
}): Promise<void> {
    const client = getInsforgeClient();
    const { error } = await (client as any).database
        .from('faculty_approvals')
        .insert([{ ...params, status: 'pending' }]);
    if (error) throw error;
}
