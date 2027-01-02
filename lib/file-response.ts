export function fileResponse(bytes: Uint8Array | string, fileName: string, type: string) {
  const data = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  // Streamed so large files are not limited by the serverless response size.
  const stream = new ReadableStream({
    start(controller) {
      for (let offset = 0; offset < data.length; offset += 1024 * 1024) {
        controller.enqueue(new Uint8Array(data.subarray(offset, offset + 1024 * 1024)));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
