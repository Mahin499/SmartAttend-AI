import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
    params: Promise<{
        path?: string[];
    }>;
};

function buildTargetUrl(path: string[]): string | null {
    const cleanPath = path.filter(Boolean);
    const aiServiceBase =
        process.env.AI_SERVICE_URL ||
        process.env.NEXT_PUBLIC_AI_SERVICE_URL ||
        "";
    const insforgeBase =
        process.env.INSFORGE_BASE_URL ||
        process.env.NEXT_PUBLIC_INSFORGE_BASE_URL ||
        "";

    if (aiServiceBase) {
        const trimmedBase = aiServiceBase.replace(/\/+$/, "");
        const suffix = cleanPath.length ? `/${cleanPath.join("/")}` : "";
        return `${trimmedBase}${suffix}`;
    }

    if (insforgeBase && cleanPath.length > 0) {
        const trimmedBase = insforgeBase.replace(/\/+$/, "");
        const pathSuffix = cleanPath.join("/");
        return `${trimmedBase}/functions/v1/ai-engine/${pathSuffix}`;
    }

    return null;
}

async function proxyToAiService(request: NextRequest, context: RouteContext) {
    const { path = [] } = await context.params;
    const targetUrl = buildTargetUrl(path);

    if (!targetUrl) {
        return NextResponse.json(
            {
                status: "offline",
                error: "AI service is not configured. Set AI_SERVICE_URL for live recognition or configure InsForge AI fallback for enroll/recognize.",
            },
            { status: 503 }
        );
    }

    const incomingUrl = new URL(request.url);
    const forwardUrl = new URL(targetUrl);
    forwardUrl.search = incomingUrl.search;

    const headers = new Headers(request.headers);
    headers.delete("host");
    headers.delete("content-length");
    headers.set("ngrok-skip-browser-warning", "true");
    
    // Inject API key if routing to Deno edge function
    if (!process.env.AI_SERVICE_URL && !process.env.NEXT_PUBLIC_AI_SERVICE_URL && process.env.GEMINI_API_KEY) {
        headers.set("x-gemini-key", process.env.GEMINI_API_KEY);
    }

    const init: RequestInit = {
        method: request.method,
        headers,
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
    };

    if (request.method !== "GET" && request.method !== "HEAD") {
        init.body = await request.arrayBuffer();
    }

    try {
        const response = await fetch(forwardUrl, init);
        const responseHeaders = new Headers(response.headers);
        responseHeaders.delete("content-length");
        responseHeaders.delete("content-encoding");
        responseHeaders.delete("transfer-encoding");

        return new NextResponse(await response.arrayBuffer(), {
            status: response.status,
            headers: responseHeaders,
        });
    } catch (error) {
        const message =
            error instanceof Error ? error.message : "Failed to reach AI service";

        return NextResponse.json(
            {
                status: "offline",
                error: message,
                target: forwardUrl.toString(),
            },
            { status: 502 }
        );
    }
}

export { proxyToAiService as GET };
export { proxyToAiService as POST };
export { proxyToAiService as PUT };
export { proxyToAiService as PATCH };
export { proxyToAiService as DELETE };
export { proxyToAiService as OPTIONS };
