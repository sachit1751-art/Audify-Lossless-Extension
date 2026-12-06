export interface FlacStreamInfo {
  verified: boolean;
  codec: "FLAC" | "unknown";
  sampleRate?: number;
  bitDepth?: number;
  channels?: number;
  durationSeconds?: number;
  totalSamples?: number;
  reason?: string;
}

/** Parse the FLAC marker and STREAMINFO block from the first 42 bytes. */
export function parseFlacStreamInfo(bytes: Uint8Array): FlacStreamInfo {
  if (bytes.length < 4 || String.fromCharCode(...bytes.subarray(0, 4)) !== "fLaC") {
    return { verified: false, codec: "unknown", reason: "FLAC signature not found" };
  }
  if (bytes.length < 42 || (bytes[4]! & 0x7f) !== 0 || (bytes[5]! << 16 | bytes[6]! << 8 | bytes[7]!) !== 34) {
    return { verified: false, codec: "FLAC", reason: "STREAMINFO block is missing or incomplete" };
  }
  const sampleRate = bytes[18]! * 4096 + bytes[19]! * 16 + (bytes[20]! >>> 4);
  const channels = ((bytes[20]! >>> 1) & 0x07) + 1;
  const bitDepth = (((bytes[20]! & 0x01) << 4) | (bytes[21]! >>> 4)) + 1;
  const totalSamples =
    (bytes[21]! & 0x0f) * 0x100000000 +
    bytes[22]! * 0x1000000 +
    bytes[23]! * 0x10000 +
    bytes[24]! * 0x100 +
    bytes[25]!;
  return {
    verified: sampleRate > 0 && totalSamples > 0,
    codec: "FLAC",
    sampleRate,
    bitDepth,
    channels,
    totalSamples,
    durationSeconds: sampleRate > 0 ? totalSamples / sampleRate : undefined,
    ...((sampleRate > 0 && totalSamples > 0) ? {} : { reason: "Invalid STREAMINFO values" }),
  };
}

/**
 * Read only the FLAC header from the upstream. A Range request is preferred;
 * if the server ignores Range, stop after the small header prefix is received.
 */
export async function inspectFlacStream(url: string): Promise<{
  upstreamStatus: number;
  upstreamContentType: string | null;
  rangeSupported: boolean;
  flac: FlacStreamInfo;
}> {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error("Only HTTPS stream URLs can be inspected");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(url, {
      headers: { Range: "bytes=0-65535", Accept: "audio/flac, application/octet-stream;q=0.9, */*;q=0.1" },
      signal: controller.signal,
    });
    if (!response.body) {
      return {
        upstreamStatus: response.status,
        upstreamContentType: response.headers.get("content-type"),
        rangeSupported: response.status === 206,
        flac: { verified: false, codec: "unknown", reason: "Upstream returned no response body" },
      };
    }
    const reader = response.body.getReader();
    const prefix = new Uint8Array(42);
    let length = 0;
    try {
      while (length < prefix.length) {
        const { done, value } = await reader.read();
        if (done) break;
        const take = Math.min(value.length, prefix.length - length);
        prefix.set(value.subarray(0, take), length);
        length += take;
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
    return {
      upstreamStatus: response.status,
      upstreamContentType: response.headers.get("content-type"),
      rangeSupported: response.status === 206,
      flac: parseFlacStreamInfo(prefix.subarray(0, length)),
    };
  } finally {
    clearTimeout(timer);
  }
}
