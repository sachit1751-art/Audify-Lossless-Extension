import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "../src/app.js";

const env = { PROVIDER_BASE_URL: "https://provider.example/api" };
const request = path => new Request(`https://extension.example${path}`);

test("publishes an Audify-compatible playback-only manifest", async () => {
  const response = await handleRequest(request("/manifest.json"), {});
  const manifest = await response.json();
  assert.equal(response.status, 200);
  assert.equal(manifest.id, "audify-lossless");
  assert.deepEqual(manifest.resources, ["search", "stream"]);
  assert.equal(manifest.allowDownloads, false);
  assert.equal(manifest.settings[0].default, "LOSSLESS");
});

test("uses the native Monochrome integration as the default provider", async () => {
  const response = await handleRequest(request("/health"), {});
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.providers.find(provider => provider.id === "monochrome").configured, true);
});

test("health lists every provider slot and its configuration state", async () => {
  const response = await handleRequest(request("/health"), {
    DEEZER_BASE_URL: "https://deezer-adapter.example/api",
  });
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.configured, true);
  assert.equal(body.providers.length, 7);
  assert.equal(body.providers.find(provider => provider.id === "deezer").configured, true);
  assert.equal(body.providers.find(provider => provider.id === "qobuzdl").configured, false);
});

test("active health checks report upstream failures without hiding configured state", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response("unavailable", { status: 503 });
  const response = await handleRequest(request("/health?check=1"), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.checked, true);
  assert.equal(body.healthy, 0);
  assert.equal(body.unhealthy, 2);
  assert.deepEqual(new Set(body.checks.map(item => item.id)), new Set(["monochrome", "custom"]));
  assert.ok(body.checks.every(item => item.status === "unhealthy"));
});

test("uses the official Monochrome track search API and labels its results FLAC", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let requestedUrl;
  globalThis.fetch = async url => {
    requestedUrl = new URL(url);
    return new Response(JSON.stringify({ tracks: [{
      id: "158277974031556608", title: "Blue", artistNames: ["Artist"], albumTitle: "Album",
      duration: 210, artwork: "https://covers.example/blue.jpg",
    }] }), { headers: { "content-type": "application/json" } });
  };
  const response = await handleRequest(request("/c/search?q=Blue&quality=LOSSLESS"), {});
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(requestedUrl.hostname, "tracks.monochrome.st");
  assert.equal(requestedUrl.pathname, "/search/tracks");
  assert.equal(body.tracks[0].id, "monochrome:158277974031556608");
  assert.equal(body.tracks[0].format, "FLAC");
  assert.equal(body.tracks[0].audioQuality, "LOSSLESS");
  assert.equal(body.tracks[0].artist, "Artist");
});

test("returns Monochrome's direct FLAC stream URL without proxying audio bytes", async () => {
  const response = await handleRequest(request("/stream/monochrome%3A158277974031556608?quality=LOSSLESS"), {});
  const stream = await response.json();
  assert.equal(response.status, 200);
  assert.equal(stream.url, "https://tracks.monochrome.st/track/158277974031556608");
  assert.equal(stream.format, "FLAC");
  assert.equal(stream.quality, "LOSSLESS");
  assert.equal(stream.mimeType, "audio/flac");
  assert.equal(stream.encrypted, false);
});

test("rejects malformed Monochrome track ids", async () => {
  const response = await handleRequest(request("/stream/monochrome%3Ahttps%3A%2F%2Fevil.example%2Fa.flac"), {});
  assert.equal(response.status, 400);
});

test("supports provider-specific manifests and multi-provider search", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const multiEnv = {
    QOBUZ_UPSTREAM_BASE_URL: "https://qobuz-adapter.example/api",
    DEEZER_BASE_URL: "https://deezer-adapter.example/api",
  };
  const manifest = await handleRequest(request("/a/manifest.json"), multiEnv);
  assert.equal(manifest.status, 200);
  globalThis.fetch = async url => new Response(JSON.stringify({ tracks: [{
    id: new URL(url).hostname.split("-")[0], title: "Song", artist: "Artist", format: "FLAC",
  }] }));
  const response = await handleRequest(request("/search?q=Song"), multiEnv);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.tracks.length, 3);
  assert.deepEqual(new Set(body.tracks.map(track => track.source)), new Set(["qobuzdl", "deezer", "monochrome"]));
});

test("returns a clear error when every configured adapter fails", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response("unavailable", { status: 503 });
  const response = await handleRequest(request("/search?q=Song"), env);
  const body = await response.json();
  assert.equal(response.status, 502);
  assert.match(body.error, /All configured providers failed/);
});

test("normalises provider search results into Audify track fields", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({ tracks: [{
    id: "track-1", title: "Blue", artist: "Artist", album: "Album", duration: 210,
    format: "flac", audioQuality: "LOSSLESS", artworkURL: "https://cdn.example/cover.jpg",
  }] }), { headers: { "content-type": "application/json" } });
  const response = await handleRequest(request("/search?q=Blue&quality=LOSSLESS"), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  const customTrack = body.tracks.find(track => track.source === "custom");
  assert.equal(customTrack.id, "custom:track-1");
  assert.equal(customTrack.format, "FLAC");
  assert.equal(customTrack.duration, 210);
  assert.equal(body.providers.find(provider => provider.id === "custom").status, "healthy");
});

test("rejects unknown stream format and quality metadata", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({
    url: "https://media.example/audio.bin", format: "UNKNOWN", quality: "ULTRA", encrypted: false,
  }));
  const response = await handleRequest(request("/stream/custom%3Atrack-1"), env);
  assert.equal(response.status, 404);
});

test("returns lossless stream metadata and rejects encrypted or unsafe URLs", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({
    url: "https://media.example/track.flac", format: "FLAC", codec: "flac", container: "flac",
    sampleRate: 96000, bitDepth: 24, bitrate: 2304000, encrypted: false,
  }), { headers: { "content-type": "application/json" } });
  const response = await handleRequest(request("/stream/custom%3Atrack-1?quality=LOSSLESS"), env);
  const stream = await response.json();
  assert.equal(response.status, 200);
  assert.equal(stream.codec, "flac");
  assert.equal(stream.sampleRate, 96000);
  globalThis.fetch = async () => new Response(JSON.stringify({ url: "http://127.0.0.1/audio.flac", encrypted: false }));
  const unsafe = await handleRequest(request("/stream/custom%3Atrack-1"), env);
  assert.equal(unsafe.status, 404);
});

test("does not return encrypted streams", async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({ url: "https://media.example/a.flac", encrypted: "widevine" }));
  const response = await handleRequest(request("/stream/custom%3Atrack-1"), env);
  assert.equal(response.status, 404);
});
