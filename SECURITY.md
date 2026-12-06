# Security Policy

Report vulnerabilities privately to the repository owner. Do not publish API keys, provider credentials, signed stream URLs, or personal data in issues.

The extension is designed to call one explicitly configured HTTPS provider adapter. It rejects redirects, encrypted streams, and private/local audio URLs. Deployments should set `ALLOWED_AUDIO_HOSTS` to the expected media CDN hosts whenever practical.
