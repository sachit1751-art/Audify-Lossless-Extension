import test from "node:test";
import assert from "node:assert/strict";
import { parseFlacStreamInfo } from "../src/diagnostics.js";

test("parses FLAC STREAMINFO sample rate, bit depth, channels and duration", () => {
  const bytes = new Uint8Array(42);
  bytes.set([0x66, 0x4c, 0x61, 0x43], 0); // fLaC
  bytes.set([0x00, 0x00, 0x00, 0x22], 4); // STREAMINFO, 34 bytes
  const sampleRate = 44_100;
  const channels = 2;
  const bitDepth = 16;
  const totalSamples = 44_100 * 60;
  const packed =
    (BigInt(sampleRate) << 44n) |
    (BigInt(channels - 1) << 41n) |
    (BigInt(bitDepth - 1) << 36n) |
    BigInt(totalSamples);
  for (let i = 0; i < 8; i += 1)
    bytes[18 + i] = Number((packed >> BigInt((7 - i) * 8)) & 0xffn);

  assert.deepEqual(parseFlacStreamInfo(bytes), {
    verified: true,
    codec: "FLAC",
    sampleRate: 44_100,
    bitDepth: 16,
    channels: 2,
    totalSamples: 2_646_000,
    durationSeconds: 60,
  });
});

test("does not trust a filename or declared format when FLAC marker is absent", () => {
  assert.deepEqual(parseFlacStreamInfo(new TextEncoder().encode("not flac")), {
    verified: false,
    codec: "unknown",
    reason: "FLAC signature not found",
  });
});
