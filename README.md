# Audify Lossless Extension

**One server. Six provider slots. One URL to add to Audify.**

This is the self-hosted addon service for Audify. Deploy it once, add the provider services you are authorised to use, then connect its URL in Audify. You do not need to build or install another APK.

## Deploy in one tap

Choose one host:

[![Deploy to Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fsachit1751-art%2FAudify-Lossless-Extension&project-name=audify-lossless-extension&repository-name=audify-lossless-extension)

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fsachit1751-art%2FAudify-Lossless-Extension)

Vercel is the simplest option for a phone. Sign in, tap **Deploy**, and wait for the deployment URL. Cloudflare may ask you to connect GitHub and authorise the repository.

**You do not need to clone this repo or run terminal commands.**

## Add provider access

The deployment includes default upstream URLs for Qobuz-DL, LastBabe, Monochrome, Deezer, Eljohnzc, and Instable. These are configurable in `wrangler.toml` and `.env.example`; override them only with endpoints you are authorised to use. The extension still expects the documented adapter API (`/search`, `/stream/:id`, and `/health`) for the generic providers, so a configured URL is not proof that the upstream is compatible or reachable. Keep API keys in the host's secret/environment settings; never put them in the repository or Audify app.

| Provider | Base URL variable | Optional API key variable |
| --- | --- | --- |
| Qobuz-DL | `QOBUZ_UPSTREAM_BASE_URL` | `QOBUZDL_API_KEY` |
| LastBabe | `LASTBABE_BASE_URL` | `LASTBABE_API_KEY` |
| Monochrome | `MONOCHROME_BASE_URL` (defaults to `https://tracks.monochrome.st`) | — |
| Deezer | `DEEZER_BASE_URL` | `DEEZER_API_KEY` |
| Eljohnzc | `ELJOHNZC_BASE_URL` | `ELJOHNZC_API_KEY` |
| Instable | `INSTABLE_BASE_URL` | `INSTABLE_API_KEY` |
| Custom | `PROVIDER_BASE_URL` | `CUSTOM_API_KEY` |

A base URL must be an HTTPS endpoint for an adapter you control or are authorised to use. Monochrome is preconfigured and does not require a custom adapter URL. Other provider slots require an endpoint implementing the search and stream API described below. After changing environment variables, redeploy/restart the service so the changes take effect.

## Connect to Audify

1. Copy the deployed site's base URL. Do not add `/search` or `/stream`.
2. Open **Audify → Settings → Sources → Add an Addon**.
3. Enter a name such as `Audify Lossless` and paste the URL.
4. Save and enable the addon.

That's it. The root URL searches all configured providers together. Provider routes are available at `/a` through `/f` if you want to test one provider separately.

## Check whether it works

Open these links using your deployed domain:

- `/health` — shows which provider slots have URLs configured.
- `/health?check=1` — actively calls each configured adapter's `GET /health` endpoint and reports healthy/unhealthy status and latency.
- `/manifest.json` — checks the Audify addon manifest.
- `/search?q=test&quality=LOSSLESS` — tests provider search.

`configured: true` only means a URL is present. Use `/health?check=1` to verify upstream reachability, then run a real search and stream in Audify. Search responses also include per-provider success/failure details so a failing provider does not hide successful results from the others.

## Adapter API

Every upstream adapter must support:

`GET /search?q=TRACK&quality=LOSSLESS`

Return `{ "tracks": [{ "id": "...", "title": "...", "artist": "..." }] }`. Optional track fields: `album`, `duration`, `artworkURL`, `format`, `audioQuality`. Supported formats are FLAC, ALAC, WAV, AIFF, MP3, AAC, OPUS, OGG, and M4A. Supported quality labels are LOSSLESS, HIGH, and LOW.

`GET /stream/TRACK_ID?quality=LOSSLESS`

Return `{ "url": "https://...", "encrypted": false }`. Optional metadata: `format`, `quality`, `codec`, `container`, `sampleRate`, `bitDepth`, `bitrate`, `mimeType`. Stream format and quality values are validated; encrypted, non-HTTPS, and local/private URLs are rejected.

`GET /health` should return a successful HTTP status when the adapter is ready. The extension uses this endpoint for active health checks. Provider-specific bearer tokens are sent only from the server using the matching `*_API_KEY` environment variable.

The service rejects non-HTTPS audio URLs, private/local hosts, and encrypted streams. It does not store audio or proxy audio bytes.

## Local development (optional)

Only for developers. Requires Node.js 22.12+.

```bash
npm install
npm run dev
npm run check
```

For Cloudflare local testing, use `npm run dev:cf`. Put local secrets in `.dev.vars`; do not commit that file.

## Important

Monochrome has a native adapter. It uses Monochrome's track search endpoint (`GET /search/tracks?q=...&limit=...`) and direct FLAC playback endpoint (`GET /track/:id`). The default upstream is `https://tracks.monochrome.st`; set `MONOCHROME_BASE_URL` only if Monochrome supplies a different authorised compatible endpoint. Search results are labelled FLAC/LOSSLESS according to Monochrome's own client implementation. The extension returns the direct stream URL and does not proxy or store audio bytes. The documented track API flow does not use Monochrome account sign-in, so this integration does not collect passwords or session cookies.

Qobuz-DL, LastBabe, Deezer, Eljohnzc, Instable, and Custom remain independent adapter slots. Each requires a compatible endpoint you control or are authorised to use. Do not point a slot at an undocumented or access-control-circumvention endpoint. Some upstreams may require approval, a paid account, or their own authorised adapter. This project does not bypass DRM, decrypt protected streams, or provide access to content you are not authorised to use.

This is an independent community project and is not affiliated with Qobuz, Deezer, or the other named services.

## License

MIT. See [LICENSE](LICENSE).
