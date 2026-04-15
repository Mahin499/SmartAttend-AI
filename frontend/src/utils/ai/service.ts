export const AI_SERVICE_PROXY_BASE = "/api/ai/service";
export const AI_ENROLL_ENDPOINT = `${AI_SERVICE_PROXY_BASE}/api/enroll`;
export const AI_RECOGNIZE_ENDPOINT = `${AI_SERVICE_PROXY_BASE}/api/recognize`;
export const AI_DETECT_ENDPOINT = `${AI_SERVICE_PROXY_BASE}/api/detect`;
export const AI_REPORT_ENDPOINT = `${AI_SERVICE_PROXY_BASE}/api/reports/attendance`;
export const AI_REFRESH_EMBEDDINGS_ENDPOINT = `${AI_SERVICE_PROXY_BASE}/api/refresh_embeddings`;
export const AI_START_SESSION_ENDPOINT = `${AI_SERVICE_PROXY_BASE}/start_session`;
export const AI_STOP_CAMERA_ENDPOINT = `${AI_SERVICE_PROXY_BASE}/stop_camera`;

export const AIEngine = {
    loadModels: async () => {
        // Just ping health to ensure backend is accessible
        try {
            await fetch('/api/ai/health', { method: 'GET' });
        } catch (err) {
            console.error("Failed to connect to AI engine", err);
        }
    },
    train: async (students: any[]) => {
        // The Python backend caches these from DB, but we could trigger a refresh.
        try {
            await fetch(AI_REFRESH_EMBEDDINGS_ENDPOINT, { method: 'POST' });
        } catch (err) {}
    },
    recognize: async (video: HTMLVideoElement) => {
        return new Promise<any>((resolve, reject) => {
            const canvas = document.createElement("canvas");
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext("2d");
            if (!ctx) return resolve({ status: 'error', message: 'Canvas error' });
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            canvas.toBlob(async (blob) => {
                if (!blob) return resolve({ status: 'error', message: 'Blob creation failed' });
                const formData = new FormData();
                formData.append("frame", blob, "frame.jpg");
                try {
                    const res = await fetch(AI_RECOGNIZE_ENDPOINT, {
                        method: "POST",
                        body: formData
                    });
                    if (!res.ok) throw new Error("AI Backend Error");
                    resolve(await res.json());
                } catch (err: any) {
                    resolve({ status: 'error', message: err.message });
                }
            }, "image/jpeg", 0.85);
        });
    }
};
