# HealthDastaan Backend - Deployment Architecture

This document outlines the production and staging deployment topology, reverse proxy routing, TLS termination, and network boundaries.

---

## Infrastructure Topology

```
                       Internet
                          │
                   [HTTPS : 443]
                          │
                          ▼
            ┌───────────────────────────┐
            │   Nginx Reverse Proxy     │
            │ (TLS Termination / Certs) │
            └─────────────┬─────────────┘
                          │
       ┌──────────────────┴──────────────────┐
       ▼                                     ▼
api.healthdastaan.com              staging.healthdastaan.com
(Production Instance)                 (Staging Instance)
       │                                     │
       ▼                                     ▼
 ┌───────────────┐                     ┌───────────────┐
 │ NestJS API    │                     │ NestJS API    │
 │ (Port 3000)   │                     │ (Port 3000)   │
 └───────┬───────┘                     └───────┬───────┘
         │                                     │
         ├───────────────────┬─────────────────┤
         ▼                   ▼                 ▼
 ┌───────────────┐   ┌───────────────┐ ┌───────────────┐
 │  PostgreSQL   │   │ MinIO Storage │ │  AI Service   │
 │ (pgvector 16) │   │ (Docs Bucket) │ │ (FastAPI 3.12)│
 └───────────────┘   └───────────────┘ └───────────────┘
                                       (PRIVATE NETWORK)
```

---

## Domain Routing

| Domain | Target | Access Level | Description |
|---|---|---|---|
| `api.healthdastaan.com` | `backend:3000` | Public (via Nginx HTTPS) | Production NestJS Monolith |
| `staging.healthdastaan.com` | `backend_staging:3000` | Public / VPN-restricted | Staging NestJS Monolith |
| *Internal Network* | `ai-service:8000` | **Private Only** | Python FastAPI AI service; no public routes |
| *Internal Network* | `postgres:5432` | **Private Only** | Primary PostgreSQL with pgvector |
| *Internal Network* | `minio:9000` | Private / Signed URLs | Object storage for medical files |

---

## Network Isolation & Security Rules

1. **Private AI Service**:
   - The FastAPI AI service container (`ai-service`) **must never** expose host ports in production or staging compose manifests.
   - All client interactions (Flutter, Next.js) route through the NestJS API at `/v1/*`.
   - The backend proxies requests to `http://ai-service:8000` across the internal Docker bridge network `healthdastaan-net`.

2. **TLS / HTTPS**:
   - Let's Encrypt (Certbot) certificates auto-renewed at `/etc/letsencrypt`.
   - Strict Transport Security (HSTS), TLS 1.3/1.2, and secure cipher suites configured in Nginx.

3. **Prisma Migrations on Deployment**:
   - Container startup runs `npx prisma migrate deploy` prior to launching the NestJS runtime.
   - Zero-downtime rolling deploys ensure backward-compatible schema changes.

4. **Environment Segregation**:
   - Production secrets managed via a secret manager (e.g., Vault, AWS Secrets Manager, or Railway/Docker Swarm secrets).
   - `.env` files are strictly excluded from source control.
