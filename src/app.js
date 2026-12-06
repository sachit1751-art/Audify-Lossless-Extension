const QUALITY_VALUES = new Set(["LOSSLESS", "HIGH", "LOW"]);
const AUDIO_FORMATS = new Set(["FLAC", "ALAC", "WAV", "AIFF", "MP3", "AAC", "OPUS", "OGG", "M4A"]);
const MAX_JSON_BYTES = 1_000_000;
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_PROVIDER_URLS = {
  qobuzdl: "https://qobuz-dll.foreyou.workers.dev",
  lastbabe: "https://lastbabe.velixir.run",
  monochrome: "https://tracks.monochrome.st",
  deezer: "https://dzr.tabs-vs-spaces.wtf",
  eljohnzc: "https://eljohnzc-addon.de.deplexo.com/4433c7caff7fd070309e",
  instable: "https://instable.arcod.xyz",
};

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

const PROVIDERS = [
  { id: "qobuzdl", prefix: "/a", variable: "QOBUZ_UPSTREAM_BASE_URL", label: "Qobuz-DL" },
  { id: "lastbabe", prefix: "/b", variable: "LASTBABE_BASE_URL", label: "LastBabe" },
  { id: "monochrome", prefix: "/c", variable: "MONOCHROME_BASE_URL", label: "Monochrome" },
  { id: "deezer", prefix: "/d", variable: "DEEZER_BASE_URL", label: "Deezer" },
  { id: "eljohnzc", prefix: "/e", variable: "ELJOHNZC_BASE_URL", label: "Eljohnzc" },
  { id: "instable", prefix: "/f", variable: "INSTABLE_BASE_URL", label: "Instable" },
  { id: "custom", prefix: "/g", variable: "PROVIDER_BASE_URL", label: "Custom provider" },
];

function configuredProvider(env, definition) {
  const raw = String(env[definition.variable] || DEFAULT_PROVIDER_URLS[definition.id] || "").trim();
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

async function providerJson(url, env, providerId) {
  const timeout = Math.min(Math.max(Number(env.UPSTREAM_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS, 1000), 20_000);
  const headers = { accept: "application/json" };
  const token = env[`${providerId.toUpperCase()}_API_KEY`] || env.PROVIDER_API_KEY;
  if (token) headers.authorization = `Bearer ${token}`;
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
  const rawFormat = String(track.format || track.codec || "").trim().toUpperCase();
  const format = AUDIO_FORMATS.has(rawFormat) ? rawFormat : "";
  const rawQuality = String(track.audioQuality || track.quality || "").trim().toUpperCase();
  const quality = QUALITY_VALUES.has(rawQuality) ? rawQuality : "";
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
  const rawFormat = String(stream.format || stream.codec || "FLAC").trim().toUpperCase();
  const format = AUDIO_FORMATS.has(rawFormat) ? rawFormat : "";
  if (!format) return null;
  const codec = String(stream.codec || format).trim().toLowerCase();
  const container = String(stream.container || format).trim().toLowerCase();
  const rawQuality = String(stream.quality || stream.audioQuality || "LOSSLESS").trim().toUpperCase();
  const quality = QUALITY_VALUES.has(rawQuality) ? rawQuality : "";
  if (!quality) return null;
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

function providerList(env) {
  return PROVIDERS.map(definition => ({ ...definition, url: configuredProvider(env, definition) })).filter(item => item.url);
}

function routeProvider(pathname, providers) {
  const route = PROVIDERS.find(item => item.prefix !== "/g" && pathname.startsWith(`${item.prefix}/`));
  if (!route) return { provider: null, routeId: null, path: pathname };
  return { provider: providers.find(item => item.id === route.id) || null, routeId: route.id, path: pathname.slice(route.prefix.length) || "/" };
}

async function searchProvider(provider, query, quality, env) {
  if (provider.id === "monochrome") {
    const baseUrl = provider.url.toString().replace(/\/+$/, "");
    const upstream = new URL(`${baseUrl}/search/tracks`);
    upstream.searchParams.set("q", query);
    upstream.searchParams.set("limit", "30");
    const response = await fetch(upstream, {
      headers: { accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(Math.min(Math.max(Number(env.UPSTREAM_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS, 1000), 20_000)),
    });
    if (!response.ok) throw new Error(`Monochrome returned HTTP ${response.status}`);
    const result = await readJsonLimited(response);
    return (Array.isArray(result?.tracks) ? result.tracks : [])
      .map(track => {
        const id = String(track?.trackId ?? track?.id ?? "").trim();
        const title = String(track?.title ?? "").trim();
        const artist = Array.isArray(track?.artistNames)
          ? track.artistNames.join(", ")
          : Array.isArray(track?.artists)
            ? track.artists.map(item => item?.name || item?.displayName).filter(Boolean).join(", ")
            : String(track?.artist ?? "").trim();
        if (!id || id.length > 512 || !title || !artist || track?.playable === false) return null;
        const rawDuration = Number(track.duration);
        const duration = Number.isFinite(rawDuration) && rawDuration > 0
          ? (rawDuration > 1000 ? Math.round(rawDuration / 1000) : Math.round(rawDuration))
          : undefined;
        const artwork = track.artwork || track.cover || "";
        return {
          id: `monochrome:${id}`,
          title: title.slice(0, 300),
          artist: artist.slice(0, 300),
          album: String(track.albumTitle || track.releaseTitle || track.release?.title || "").slice(0, 300),
          ...(duration ? { duration } : {}),
          ...(typeof artwork === "string" && artwork.startsWith("https://") ? { artworkURL: artwork } : {}),
          format: "FLAC",
          audioQuality: "LOSSLESS",
          source: "monochrome",
        };
      })
      .filter(Boolean)
      .slice(0, 30);
  }
  const upstream = new URL(`${provider.url.toString()}/search`);
  upstream.searchParams.set("q", query);
  upstream.searchParams.set("quality", quality);
  const result = await providerJson(upstream, env, provider.id);
  return (Array.isArray(result?.tracks) ? result.tracks : [])
    .map(mapTrack).filter(Boolean).slice(0, 30)
    .map(track => ({ ...track, id: `${provider.id}:${track.id}`, source: provider.id }));
}

async function checkProvider(provider, env) {
  const started = Date.now();
  try {
    const endpoint = provider.id === "monochrome"
      ? new URL(`${provider.url.toString()}/search/tracks?q=audify-health-check&limit=1`)
      : new URL(`${provider.url.toString()}/health`);
    const timeout = Math.min(Math.max(Number(env.UPSTREAM_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS, 1000), 20_000);
    const headers = { accept: "application/json" };
    const token = env[`${provider.id.toUpperCase()}_API_KEY`] || env.PROVIDER_API_KEY;
    if (token) headers.authorization = `Bearer ${token}`;
    const response = await fetch(endpoint, { headers, redirect: "error", signal: AbortSignal.timeout(timeout) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (provider.id === "monochrome") await readJsonLimited(response);
    return { id: provider.id, status: "healthy", latencyMs: Date.now() - started };
  } catch (cause) {
    const message = cause?.name === "TimeoutError" || cause?.name === "AbortError"
      ? "Health check timed out"
      : (cause?.message || "Health check failed").slice(0, 120);
    return { id: provider.id, status: "unhealthy", latencyMs: Date.now() - started, error: message };
  }
}

export async function handleRequest(request, env = {}) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "GET") return error("Method not allowed", 405);

  if (url.pathname === "/health") {
    const providers = providerList(env);
    const checks = url.searchParams.get("check") === "1"
      ? await Promise.all(providers.map(provider => checkProvider(provider, env)))
      : [];
    return json({
      ok: true,
      service: "audify-lossless-extension",
      configured: providers.length > 0,
      checked: checks.length > 0,
      healthy: checks.filter(item => item.status === "healthy").length,
      unhealthy: checks.filter(item => item.status === "unhealthy").length,
      checks,
      providers: PROVIDERS.map(definition => ({
        id: definition.id,
        name: definition.label,
        route: definition.prefix,
        configured: providers.some(provider => provider.id === definition.id),
      })),
    });
  }

  const manifestRoute = routeProvider(url.pathname, []);
  if (manifestRoute.path === "/manifest.json") {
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

  const providers = providerList(env);
  if (!providers.length) return error("No providers are configured. Set one or more provider HTTPS base URLs that you control or are authorised to use.", 503);
  const routed = routeProvider(url.pathname, providers);
  const pathname = routed.path;
  if (routed.routeId && !routed.provider) return error("This provider route is not configured", 503);

  try {
    if (pathname === "/search") {
      const query = (url.searchParams.get("q") || "").trim();
      if (!query) return json({ tracks: [] });
      if (query.length > 200) return error("Search query is too long", 400);
      const quality = normaliseQuality(url.searchParams.get("quality"));
      const targets = routed.provider ? [routed.provider] : providers;
      const results = await Promise.allSettled(targets.map(provider => searchProvider(provider, query, quality, env)));
      const tracks = results.flatMap(result => result.status === "fulfilled" ? result.value : []).slice(0, 60);
      const providerResults = results.map((result, index) => result.status === "fulfilled"
        ? { id: targets[index].id, status: "healthy", count: result.value.length }
        : { id: targets[index].id, status: "unhealthy", error: (result.reason?.message || "Search failed").slice(0, 120) });
      if (results.every(result => result.status === "rejected")) {
        return json({ error: "All configured providers failed. Check their URLs, credentials, and adapter API.", providers: providerResults }, 502);
      }
      return json({ tracks, providers: providerResults });
    }

    const streamMatch = pathname.match(/^\/stream\/([^/]+)$/);
    if (streamMatch) {
      let id;
      try { id = decodeURIComponent(streamMatch[1]); } catch { return error("Invalid track id", 400); }
      if (!id || id.length > 512) return error("Invalid track id", 400);
      const separator = id.indexOf(":");
      const providerId = separator > 0 ? id.slice(0, separator) : (routed.provider?.id || "");
      const rawId = separator > 0 ? id.slice(separator + 1) : id;
      const provider = providers.find(item => item.id === providerId);
      if (!provider || (routed.provider && routed.provider.id !== provider.id)) return error("Unknown or mismatched provider track id", 404);
      let stream;
      if (provider.id === "monochrome") {
        if (!/^\d{1,32}$/.test(rawId)) return error("Invalid Monochrome track id", 400);
        const baseUrl = provider.url.toString().replace(/\/+$/, "");
        const audioUrl = safeAudioUrl(`${baseUrl}/track/${encodeURIComponent(rawId)}`, env);
        stream = audioUrl ? {
          url: audioUrl,
          format: "FLAC",
          quality: "LOSSLESS",
          codec: "flac",
          container: "flac",
          mimeType: "audio/flac",
          encrypted: false,
        } : null;
      } else {
        const upstream = new URL(`${provider.url.toString()}/stream/${encodeURIComponent(rawId)}`);
        upstream.searchParams.set("quality", normaliseQuality(url.searchParams.get("quality")));
        const result = await providerJson(upstream, env, provider.id);
        stream = mapStream(result, env);
      }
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
