# Audify Lossless

Self-hosted lossless audio addon for Audify. One deployment gives Audify a single source that searches six upstream providers and returns playable stream links.

## One-click deployment

Choose one hosting provider. Both buttons create a deployment from this repository; you still need to set the required private secret before the service can answer requests.

<p>
  <a href="https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2Fsachit1751-art%2FAudify-Lossless-Extension"><img src="https://deploy.workers.cloudflare.com/button" alt="Deploy to Cloudflare Workers"></a>
  &nbsp;
  <a href="https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fsachit1751-art%2FAudify-Lossless-Extension&project-name=audify-lossless-extension&repository-name=audify-lossless-extension&env=QOBUZ_ID_SECRET"><img src="https://vercel.com/button" alt="Deploy to Vercel"></a>
</p>

### Cloudflare Workers

1. Select **Deploy to Cloudflare** above and authorize Cloudflare and GitHub.
2. Keep the project name `audify-lossless-extension` and deploy. The provider URLs and `QOBUZ_PROVIDER=multi` already have defaults.
3. Open **Workers & Pages → audify-lossless-extension → Settings → Variables and Secrets**.
4. Add `QOBUZ_ID_SECRET` as a **Secret**. Generate a unique value with a password manager or secure random generator (at least 32 random bytes). Never publish it or commit it to GitHub.
5. Save and redeploy. Copy the Worker URL ending in `.workers.dev`.

`QOBUZ_ID_SECRET` is required because it signs track IDs. The service will not start without it; there is no shared default secret.

### Vercel

1. Select **Deploy to Vercel** above and authorize GitHub and Vercel.
2. Add `QOBUZ_ID_SECRET` when prompted. Use a unique value of at least 32 random bytes; keep it private.
3. Deploy and copy the production URL after the deployment completes.

Do not deploy both copies unless you specifically want two separate instances. Each instance needs its own secret.

## Connect it to Audify

1. Copy only the base deployment URL. Do not add `/search`, `/stream`, or `/manifest.json`.
2. In Audify, open **Settings → Sources → Add an Addon**.
3. Name it `Audify Lossless`, paste the URL, save, and enable it.
4. If Audify displays the addon's quality choices, select **Lossless**. Keep the app's Wi-Fi or cellular quality ceiling at **Lossless** when you want the addon to be eligible for lossless playback.

## Included providers

The default `multi` mode races these six providers and returns the first successful search result:

| Provider | Default upstream |
| --- | --- |
| Qobuz-DL | `https://qobuz-dll.foreyou.workers.dev` |
| LastBabe | `https://lastbabe.velixir.run` |
| Monochrome | `https://tracks.monochrome.st` |
| Deezer | `https://dzr.tabs-vs-spaces.wtf` |
| Eljohnzc | `https://eljohnzc-addon.de.deplexo.com/4433c7caff7fd070309e` |
| Instable | `https://instable.arcod.xyz` |

These are upstream defaults copied from the Echo Music Lossless Extension configuration. A configured URL does not guarantee that the upstream is online or compatible. Failed providers are isolated so one unavailable service does not block other successful sources. LastBabe is called only through its ordinary `/search` and `/stream/:id` API; this fork does not automate its challenge/mint flow. Instable requests use the documented JSON interface without browser-header impersonation.

You can override endpoints in Cloudflare **Variables and Secrets** or in `wrangler.toml`. Keep `QOBUZ_ID_SECRET` secret; provider URLs are ordinary configuration.

## Test the deployment

Replace `YOUR_WORKER_URL` with your Worker URL:

- `YOUR_WORKER_URL/health` — service health.
- `YOUR_WORKER_URL/manifest.json` — Audify addon manifest.
- `YOUR_WORKER_URL/search?q=test&quality=LOSSLESS` — search test.

Provider-specific routes are `/a` (Qobuz-DL), `/b` (LastBabe), `/c` (Monochrome), `/d` (Deezer), `/e` (Eljohnzc), and `/f` (Instable). Each has its own `/manifest.json`, `/search`, and `/stream/:id` routes.

## Local development

Requires Node.js 22.12 or newer.

```bash
npm install
npm run dev
npm test
npm run build
```

For Cloudflare local development, put `QOBUZ_ID_SECRET` in `.dev.vars` and run `npm run dev:cf`. Never commit `.dev.vars`.

## Notes

- Audio is not stored on disk. Monochrome audio is relayed in memory using parallel byte-range requests to improve playback stability and seeking.
- Downloads are disabled in the addon manifest.
- Only HTTPS stream URLs are accepted; encrypted streams are rejected.
- Upstream providers are third-party services and may change or become unavailable. Use services and content you are authorised to access.
- This project is an independent community fork and is not affiliated with Echo Music or the named music services.

## Credits and license

This Audify adaptation is based on [EchoMusicApp/lossless-extension](https://github.com/EchoMusicApp/lossless-extension), originally credited to Silly Kat. The upstream project is licensed under **GNU GPL-3.0**; this derivative remains under GPL-3.0. See [LICENSE](LICENSE).
