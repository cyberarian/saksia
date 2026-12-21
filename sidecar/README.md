# Saksia Indonesian Registry Sidecar

A lightweight, zero-dependency HTTP adapter that runs on an **authorized Indonesian institutional network** (university, publisher, or LLDIKTI) and normalizes **SINTA**, **ARJUNA**, and **GARUDA** API responses into the JSON contract Saksia expects.

## Why a sidecar?

SINTA, ARJUNA, and GARUDA restrict unauthenticated public REST requests from cloud IPs. Running this sidecar where you have official **Kemdiktisaintek / BIMA** API credentials—or an authorized internal proxy (including an optional local [`api-anything`](https://github.com/goodnight000/api-anything) HTTP bridge bound to `127.0.0.1`)—keeps Saksia's core server fast, stateless, and free of fragile scraping code.

## JSON Contract

Every route accepts `GET /<service>?q=<issn-or-title-or-doi>` and returns:

```json
{
  "service": "sinta",
  "query": "2502-471X",
  "data": [
    {
      "title": "Jurnal Pendidikan: Teori, Penelitian, dan Pengembangan",
      "publisher": "Universitas Negeri Malang",
      "issn": "2502-471X",
      "accreditation": "SINTA 2",
      "url": "https://sinta.kemdiktisaintek.go.id/journals/profile/..."
    }
  ]
}
```

## Quick Start

1. Set environment variables on your sidecar host:

```bash
SIDECAR_PORT=4040
SIDECAR_API_TOKEN="replace-with-random-secret"

# Point to your authorized Kemdiktisaintek/BIMA endpoints OR a local 127.0.0.1 bridge:
UPSTREAM_SINTA_URL="https://your-authorized-sinta-endpoint.example/journals"
UPSTREAM_SINTA_TOKEN=""
UPSTREAM_ARJUNA_URL="https://your-authorized-arjuna-endpoint.example/journals"
UPSTREAM_ARJUNA_TOKEN=""
UPSTREAM_GARUDA_URL="https://your-authorized-garuda-endpoint.example/documents"
UPSTREAM_GARUDA_TOKEN=""
```

2. Run the sidecar:

```bash
npx tsx sidecar/server.ts
```

3. Expose it securely over HTTPS (e.g., behind Caddy/Nginx/Cloudflare Tunnel) and point Saksia's `.env` at it:

```bash
SINTA_API_URL="https://sidecar.your-campus.ac.id/sinta"
SINTA_API_TOKEN="replace-with-random-secret"
ARJUNA_API_URL="https://sidecar.your-campus.ac.id/arjuna"
ARJUNA_API_TOKEN="replace-with-random-secret"
GARUDA_API_URL="https://sidecar.your-campus.ac.id/garuda"
GARUDA_API_TOKEN="replace-with-random-secret"
```

Once set, Saksia's **SINTA / Garuda** inspector tab automatically switches from `Portal + Live Index` to `API Connected`.
