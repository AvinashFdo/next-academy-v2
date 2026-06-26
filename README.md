# NEXT Academy v2

An online course marketplace where the general public can browse, purchase, and complete courses. Built with Next.js 16, Express, Prisma, and PostgreSQL.

## Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), TypeScript, Tailwind CSS v4, shadcn/ui v4 |
| Backend | Node.js, Express, TypeScript, Prisma v7, PostgreSQL (Neon) |
| Auth | JWT, Google OAuth (learners only), bcryptjs |
| Payments | Stripe (one-time course purchases) |
| Email | Nodemailer |
| File handling | Multer, adm-zip (H5P) |

## Project structure

```
next-academy-v2/
  frontend/    ← Next.js 16 App Router
  backend/     ← Node.js Express API
  README.md
  .gitignore
```

## Running locally

### Backend

```bash
cd backend
cp .env.example .env
# Fill in your environment variables
npm run dev
```

Backend runs on http://localhost:5000  
Health check: http://localhost:5000/api/health

### Frontend

```bash
cd frontend
cp .env.local.example .env.local
# Fill in your environment variables
npm run dev
```

Frontend runs on http://localhost:3000

## Environment variables

### Backend (`.env`)

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (Neon) |
| `JWT_SECRET` | Secret key for signing JWTs |
| `JWT_EXPIRES_IN` | Token expiry e.g. `7d` |
| `FRONTEND_URL` | Frontend URL for CORS e.g. `http://localhost:3000` |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `EMAIL_HOST` | SMTP host |
| `EMAIL_PORT` | SMTP port |
| `EMAIL_USER` | SMTP username |
| `EMAIL_PASS` | SMTP password |
| `EMAIL_FROM` | Sender address e.g. `noreply@nextacademy.com` |
| `STRIPE_SECRET_KEY` | Stripe secret key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |
| `NODE_ENV` | `development` or `production` |
| `PORT` | Server port (default `5000`) |

### Frontend (`.env.local`)

| Variable | Description |
|---|---|
| `NEXT_PUBLIC_API_URL` | Backend API URL e.g. `http://localhost:5000` |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google OAuth client ID |

## User roles

- **LEARNER** — public registration, Google login, enroll and learn
- **ADMIN** — created by admin only, manages all platform content
- **FINANCE** — created by admin only, read-only revenue and transaction access

## Build phases

- [x] Phase 1 — Foundation (scaffolding, design system, schema)
- [ ] Phase 2 — Database schema
- [ ] Phase 3 — Backend foundation
- [ ] Phase 4 — Auth system
- [ ] Phase 5 — Public facing pages
- [ ] Phase 6 — Course and lesson management
- [ ] Phase 7 — Learner experience
- [ ] Phase 8 — Certificates and emails
- [ ] Phase 9 — Payments
- [ ] Phase 10 — Finance dashboard
- [ ] Phase 11 — Production hardening
