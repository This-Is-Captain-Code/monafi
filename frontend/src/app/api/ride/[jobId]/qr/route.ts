import { backend, BackendError } from "@/lib/backend";

export const dynamic = "force-dynamic";

/** Streams a job artifact (ticket QR by default) through with the key hidden. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const name = new URL(req.url).searchParams.get("file") ?? "qr.png";

  if (!/^[\w.-]+$/.test(name)) {
    return new Response("bad file name", { status: 400 });
  }

  try {
    const upstream = await backend.file(jobId, name);
    return new Response(upstream.body, {
      headers: {
        "Content-Type":
          upstream.headers.get("content-type") ?? "application/octet-stream",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (e) {
    const err = e as BackendError;
    return new Response(String(err.message), { status: err.status ?? 502 });
  }
}
