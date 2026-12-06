const QUALITY_VALUES = new Set(["LOSSLESS", "HIGH", "LOW"]);
const MAX_JSON_BYTES = 1_000_000;
const DEFAULT_TIMEOUT_MS = 10_000;

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "content-type, authorization",
  "access-control-max-age": "86400",
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...extraHeaders,
    },
  });
}

function error(message, status = 502) {
  return json({ error: message }, status);
}

function configuredProvider(env) {
  const raw = String(env.PROVIDER_BASE_URL || "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    url.pathname = url.pathname.replace(/\/+$/, "");
    url.search = "";
    url.hash = "";
    return url;
  } catch {
    return null;
  }
}

function normaliseQuality(value) {
  const quality = String(value || "LOSSLESS").trim().toUpperCase();
  return QUALITY_VALUES.has(quality) ? quality : "LOSSLESS";
}

function safeAudioUrl(value, env) {
  if (typeof value !== "string" || value.length > 4096) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return null;
    if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) return null;
    const allowlist = String(env.ALLOWED_AUDIO_HOSTS || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
    if (allowlist.length && !allowlist.includes(host)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

async function readJsonLimited(response) {
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > MAX_JSON_BYTES) throw new Error("Provider response is too large");
  const text = await response.text();
  if (new TextEncoder().encode(text).byteLength > MAX_JSON_BYTES) throw new Error("Provider response is too large");
  try { return JSON.parse(text); } catch { throw new Error("Provider returned invalid JSON"); }
}

async function providerJson(url, env) {
  const timeout = Math.min(Math.max(Number(env.UPSTREAM_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS, 1000), 20_000);
  const headers = { accept: "application/json" };
  if (env.PROVIDER_API_KEY) headers.authorization = `Bearer ${env.PROVIDER_API_KEY}`;
  const response = await fetch(url, {
    method: "GET",
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}`);
  return readJsonLimited(response);
}

function mapTrack(track) {
  if (!track || typeof track !== "object") return null;
  const id = String(track.id ?? "").trim();
  const title = String(track.title ?? "").trim();
  const artist = String(track.artist ?? "").trim();
  if (!id || id.length > 512 || !title || !artist) return null;
  const duration = Number(track.duration);
  const format = String(track.format || track.codec || "").trim().toUpperCase();
  const quality = String(track.audioQuality || track.quality || "").trim();
  return {
    id,
    title: title.slice(0, 300),
    artist: artist.slice(0, 300),
    album: String(track.album || "").slice(0, 300),
    ...(Number.isFinite(duration) && duration > 0 ? { duration } : {}),
    ...(typeof track.artworkURL === "string" && track.artworkURL.startsWith("https://") ? { artworkURL: track.artworkURL } : {}),
    ...(format ? { format } : {}),
    ...(quality ? { audioQuality: quality } : {}),
  };
}

function mapStream(stream, env) {
  if (!stream || typeof stream !== "object") return null;
  if (stream.encrypted === true || (typeof stream.encrypted === "string" && !["", "false", "none"].includes(stream.encrypted.toLowerCase()))) return null;
  const url = safeAudioUrl(stream.url, env);
  if (!url) return null;
  const format = String(stream.format || stream.codec || "FLAC").trim().toUpperCase();
  const codec = String(stream.codec || format).trim().toLowerCase();
  const container = String(stream.container || format).trim().toLowerCase();
  const quality = String(stream.quality || stream.audioQuality || "LOSSLESS").trim();
  const sampleRate = Number(stream.sampleRate);
  const bitDepth = Number(stream.bitDepth);
  const bitrate = Number(stream.bitrate);
  return {
    url,
    format,
    quality,
    codec,
    container,
    encrypted: false,
    ...(Number.isFinite(sampleRate) && sampleRate > 0 ? { sampleRate } : {}),
    ...(Number.isFinite(bitDepth) && bitDepth > 0 ? { bitDepth } : {}),
    ...(Number.isFinite(bitrate) && bitrate > 0 ? { bitrate } : {}),
    ...(typeof stream.mimeType === "string" ? { mimeType: stream.mimeType } : {}),
  };
}

export async function handleRequest(request, env = {}) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "GET") return error("Method not allowed", 405);

  if (url.pathname === "/health") {
    return json({ ok: true, service: "audify-lossless-extension", configured: Boolean(configuredProvider(env)) });
  }

  if (url.pathname === "/manifest.json") {
    return json({
      id: "audify-lossless",
      name: "Audify Lossless",
      version: "0.1.0",
      description: "Lossless playback through a provider endpoint you control or are authorised to use.",
      resources: ["search", "stream"],
      allowDownloads: false,
      settings: [{
        key: "quality",
        type: "select",
        default: "LOSSLESS",
        options: [
          { value: "LOSSLESS", label: "Lossless / Best available" },
          { value: "HIGH", label: "High quality" },
          { value: "LOW", label: "Low data usage" },
        ],
      }],
    });
  }

  const provider = configuredProvider(env);
  if (!provider) return error("Provider is not configured. Set PROVIDER_BASE_URL to an HTTPS provider adapter you control.", 503);

  try {
    if (url.pathname === "/search") {
      const query = (url.searchParams.get("q") || "").trim();
      if (!query) return json({ tracks: [] });
      if (query.length > 200) return error("Search query is too long", 400);
      const upstream = new URL(`${provider.toString()}/search`);
      upstream.searchParams.set("q", query);
      upstream.searchParams.set("quality", normaliseQuality(url.searchParams.get("quality")));
      const result = await providerJson(upstream, env);
      const tracks = Array.isArray(result?.tracks) ? result.tracks.map(mapTrack).filter(Boolean).slice(0, 30) : [];
      return json({ tracks });
    }

    const streamMatch = url.pathname.match(/^\/stream\/([^/]+)$/);
    if (streamMatch) {
      let id;
      try { id = decodeURIComponent(streamMatch[1]); } catch { return error("Invalid track id", 400); }
      if (!id || id.length > 512) return error("Invalid track id", 400);
      const upstream = new URL(`${provider.toString()}/stream/${encodeURIComponent(id)}`);
      upstream.searchParams.set("quality", normaliseQuality(url.searchParams.get("quality")));
      const result = await providerJson(upstream, env);
      const stream = mapStream(result, env);
      if (!stream) return error("Provider did not return a safe, unencrypted HTTPS audio stream", 404);
      return json(stream);
    }

    return error("Not found", 404);
  } catch (cause) {
    const message = cause?.name === "TimeoutError" || cause?.name === "AbortError"
      ? "Provider request timed out"
      : (cause?.message || "Provider request failed").slice(0, 180);
    return error(message, 502);
  }
}
