# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Figma Design System

**Rule:** Every screen element must come from the DS — no raw hex colors, no bare frames, no hardcoded font sizes. Before adding anything new, check `.claude/skills/probook-design-system.md` which documents every color token, text style, spacing token, and component (with variants). If something is missing, add it to the DS first, then use it on screen.

- **Figma file:** `1b7MQQDvlyjtMpAUVPo20M` — Design System page + Mobile App Screens page (`52:164`)
- **DS rules + full inventory:** `.claude/skills/probook-design-system.md`
- **Active migration plan + violation categories + spacing/status token reference:** `docs/redesign-plan.md`
- **Verified screens:** Main Discovery (`52:2`), Filter Sheet (`52:105`)

---

## Project Overview

Multi-tenant SaaS for nail salon booking & worker management. Monorepo with a FastAPI backend and React frontend.

**Stack:** React 18 + TypeScript + Vite + TailwindCSS + ShadCN + TanStack Query v5 / FastAPI + SQLAlchemy 2 + PostgreSQL + Redis + Celery

---

## Commands

### Backend

```bash
# Setup (first time)
cd backend && cp .env.example .env   # then edit .env with real values
python3.12 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt

# Run dev server (requires postgres + redis running)
cd backend && uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

# Run migrations
cd backend && alembic upgrade head

# Run all tests (uses SQLite, no external services needed)
cd backend
APP_SECRET_KEY=test-secret-key-for-ci \
JWT_SECRET_KEY=test-jwt-secret-for-ci \
DATABASE_URL=sqlite:///./test.db \
REDIS_URL=redis://localhost:6379/0 \
.venv/bin/pytest tests/ -v

# Run a single test file
APP_SECRET_KEY=test-secret-key-for-ci \
JWT_SECRET_KEY=test-jwt-secret-for-ci \
DATABASE_URL=sqlite:///./test.db \
REDIS_URL=redis://localhost:6379/0 \
.venv/bin/pytest tests/test_auth.py -v

# Lint
cd backend && ruff check .

# Seed mock data (10 providers + 200 professionals, clears previous seed first)
cd backend && python scripts/seed_mock_data.py
```

### Frontend

```bash
cd frontend && cp .env.example .env  # configure VITE_API_URL, Stripe key, Google Maps key
yarn install   # yarn.lock is the tracked lock file

cd frontend
yarn dev             # Dev server on http://localhost:5174
yarn typecheck       # tsc --noEmit
yarn lint            # ESLint (zero warnings allowed)
yarn build           # TypeScript check + Vite build
yarn test            # Vitest unit tests
yarn test:e2e        # Playwright headless (auto-starts dev server)
yarn test:e2e:headed # With browser visible
```

> **Note:** CI (`ci.yml`) uses `npm ci` / `npm run` with `package-lock.json`. Both lock files exist. Use `yarn` locally, but be aware CI resolves from `package-lock.json`.

### Full stack via Docker

```bash
cd infra && docker compose up -d        # Starts postgres, redis, backend, celery, frontend
docker compose logs -f backend
docker compose down
```

---

## Architecture

### Backend (`backend/app/`)

All routers registered in `main.py` under `/api/v1/`. Each feature module lives in `modules/<name>/` and follows the pattern: `models.py` → `schemas.py` → `services.py` → `router.py`.

**19 modules:** auth, users, salons, masters, clients, sessions, calendar, booking, payments, notifications, reports, invites, services, reviews, loyalty, invoices, analytics, uploads, admin.

**Naming migration in progress:** modules are named `salons`/`masters` internally, but the primary API prefixes are now `/api/v1/providers` and `/api/v1/professionals`. The old `/api/v1/salons` and `/api/v1/masters` prefixes remain as backward-compat aliases registered in `main.py`. The same dual-route pattern applies on the frontend (`/providers` primary, `/salons` redirects; `/professionals` primary, `/masters` redirects).

Key files:
- `config.py` — Pydantic Settings; `APP_SECRET_KEY` and `JWT_SECRET_KEY` are required (no defaults); Swagger UI only enabled when `APP_DEBUG=true`
- `database.py` — SQLAlchemy 2 engine; SQLite guards for `pool_size`/`max_overflow`
- `dependencies.py` — JWT auth guards: `get_current_user()`, `require_role()`, `get_current_owner()`

### Frontend (`frontend/src/`)

- `api/` — Typed Axios layer, one file per domain (mirrors backend modules)
- `pages/public/` — Consumer-facing route components (no auth required)
- `pages/private/` — Authenticated B2B dashboard route components
- `components/` — Shared UI; `components/ui/` contains ShadCN primitives; `components/mobile/` contains DS-compliant consumer-facing components (BookingCard, ProviderCard, FilterSheet, StatusBadge, DateSelect, etc.); `components/shared/` for cross-layout shared components (NotificationItem)
- `hooks/` — TanStack Query hooks wrapping the API layer
- `context/` — Auth context (JWT storage, user state) + ThemeContext
- `features/` — Feature-scoped modules (currently `auth/`); preferred location for new feature code
- `types/` — Shared TypeScript types

Vite dev server proxies `/api/*` to `http://localhost:8000`.

**i18n:** Custom zero-dependency utility in `src/i18n.ts`; strings live in `src/locales/{en,pl,ro,uk,es}.ts`. `en.ts` defines the keys (and is bundled as the fallback); other locales are typed against it and loaded on demand before the first render. Add new keys to every locale file. Language is persisted in `localStorage` and switched via `<LanguageSwitcher>`.

**PWA:** The frontend registers a service worker (`public/sw.js`) for push notifications. ESLint is configured to ignore `sw.js` (uses `self` global). Web push subscription logic lives in `hooks/useWebNotifications.ts`.

**Notable frontend deps:**
- `yet-another-react-lightbox` — portfolio/photo gallery lightbox
- `@react-google-maps/api` — Google Maps integration
- `recharts` — analytics charts
- `react-hook-form` + `zod` — form validation

**Routing:** Two layout contexts exist in `App.tsx`:
- `<MobileLayout>` — consumer-facing tab bar (bottom nav). Routes: `/` (SalonSelectorPage), `/map`, `/saved`, `/me` (UserProfilePage). No auth required.
- `<AppLayout>` — authenticated B2B dashboard shell. Routes: `/dashboard`, `/calendar`, `/sessions`, `/professionals`, `/services`, `/reports`, `/notifications`, `/reviews`, `/analytics/owner`, `/analytics/professional`, `/invoices`, `/clients`, `/clients/:clientId`, `/admin`, `/profile/professional`, `/profile/provider`.

Routes without a layout wrapper: `/login`, `/reset-password`, `/business` (landing page for owners), `/help`, `/providers/:providerId`, `/professionals/:professionalId`, `/book/:providerId`, `/profile/client`, `/reviews/client`, `/bookings/client`, `/discover`, `/find-providers`, `/find-professionals`, `/professionals/:professionalId/split`.

`DashboardRouter` dispatches based on role: `provider_owner` → `OwnerDashboardPage`, `platform_admin` → `AdminPanelPage`, else `MasterDashboardPage`.

### Auth & Multi-tenancy

- JWT: 60-min access tokens + 30-day refresh tokens (stored in DB, rotatable)
- Roles: `PLATFORM_ADMIN` > `PROVIDER_OWNER` > `PROFESSIONAL` > `CLIENT`
- Every data table has a `provider_id` FK; all service queries filter by it
- Route handlers call `assert_owner_of_provider()` to enforce tenant isolation

### Key Flows

**Public booking** (no auth required):
```
GET /api/v1/providers/public → list salons
GET /api/v1/services/salon/:id → services with prices/durations
GET /api/v1/calendar/availability → available slots
POST /api/v1/booking/ → create booking → triggers SMS + email via Celery → returns confirmation code
```

**Upload endpoints** (`/api/v1/upload/`) are **public** (no auth required) — image upload to S3/storage is open so clients and professionals can upload photos without a JWT.

**Stripe payments:**
```
POST /api/v1/payments/checkout → create Stripe Checkout Session → return checkout_url
Client redirects to Stripe hosted page
POST /api/v1/payments/webhook ← Stripe posts on success/failure → updates session status
```

### Sign-up, listings and bookings: rules to keep

- **Unclaimed listings** (`is_claimed=false`, imported by `scrape-uk-businesses.yml`) can't be booked and show no services or prices. An owner claims one through `/business` or the listing page, and an admin approves it in the admin panel (`salons/claims.py`). Approval removes `import_source`, so the importer no longer touches the row.
- **An owner who takes clients** has a professional profile on the same account (`works_there` at sign-up, or `POST /professionals/me/own-provider`). Only ACTIVE professionals can publish hours.
- **Bookings are private.** A phone number alone never reveals one: guests need phone + confirmation code (`POST /booking/find`), and signed-in clients see bookings linked by `client_user_id`. Guest bookings move to the account in `AuthContext.login`.
- **Short addresses:** `/:handle` (`HandlePage`) serves `/@slug`, a business's own booking page (`providers.slug`, set at sign-up or claim, editable by the owner), and `/luton`, a town page. Towns are listed twice: `salons/towns.py` and `frontend/src/lib/towns.ts`. Discover opens on `HOME_TOWN`.
- **Town listings** come from `backend/scripts/scraper/import_town.py` (OpenStreetMap, facts only, credit required on the page). To remove a business on request, Freeze it: a deleted one is imported again. Invitation cards: `/print/claim/:id`, desk cards: `/print/book/:slug`.
- **Email** goes through Resend: `RESEND_API_KEY` alone turns on sending (over SMTP, `core/email.py`). Mail to `hello@probooking.app` arrives at the `POST /email/inbound` webhook (`modules/inbound`) and is forwarded to `CONTACT_FORWARD_TO`.
- **Sample reviews** (`is_demo`) are never shown or counted (`reviews/services.py:visible`).
- **Reviews need a completed booking.** One per booking, by the signed-in client it belongs to or a guest with its phone + confirmation code (`reviews/services.py`). The form opens from the booking card in My bookings; provider and professional pages only show reviews.
- **Times and money:** booking times are naive UK-local, so use `app/core/clock.py`. Do arithmetic in pence with `app/core/money.py`. `worker_payment_amount` is staff pay, never a client price.
- Password reset is offered only when SMTP is configured (`GET /auth/providers` → `password_reset`).

### Async Jobs

Celery workers (backed by Redis) handle SMS (Twilio) and email notifications. Beat scheduler runs nightly reminders.

**Notification rules** (who gets what, when, implementation status): `docs/notification-rules.md`.

```bash
celery -A app.modules.notifications.tasks worker --loglevel=info
celery -A app.modules.notifications.tasks beat --loglevel=info
```

---

## Production Deployment

- **Server**: `34.227.48.162` (AWS EC2, Ubuntu)
- **SSH**: `ssh -i ~/.ssh/service.pem ubuntu@34.227.48.162`
- **App dir**: `/opt/prof-booking`
- **Live URL**: https://probooking.app
- **Repo**: https://github.com/fix2015/prof-booking
- **Deploy method**: GitHub Actions → SSH → `docker compose -f docker-compose.prod.yml up -d` (pulls pre-built GHCR images)
- **Backend startup** (inside container): `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000` — migrations run automatically on every container start

```bash
# SSH and check containers
ssh -i ~/.ssh/service.pem ubuntu@34.227.48.162
sudo docker compose -f /opt/prof-booking/infra/docker-compose.prod.yml ps
sudo docker compose -f /opt/prof-booking/infra/docker-compose.prod.yml logs --tail=50 backend
```

---

## Database Migrations (Alembic)

Versions live in `backend/alembic/versions/`. Files are numbered `0001_`, `0002_`, etc. (one exception: `ec54709d7c95` sits between `0001` and `0002`). Current head: `0025`. Run `alembic history` to see the full chain.

When creating a new migration: `cd backend && alembic revision --autogenerate -m "description"` — then rename the file to follow the `NNNN_description.py` convention and set `down_revision` to the previous head.

---

## Known Compatibility Constraints

- **`bcrypt==3.2.2` is pinned** — bcrypt 4.x breaks passlib 1.7.4 on Python 3.13
- **Pydantic email**: use `pydantic[email]`, not bare `pydantic`
- **SQLAlchemy 2**: import `declarative_base` from `sqlalchemy.orm`, not `sqlalchemy.ext.declarative`
- **SQLite tests**: `pool_size`/`max_overflow` are skipped via `_is_sqlite` check in `database.py`
- **Frontend dev port**: `5174` (not 5173) — Playwright config targets this port
- **Currency is GBP (£)** — all prices display in pounds sterling, not dollars. Use `£` in UI strings and formatters.
- **Husky pre-commit hook** runs `npm test` — commits will fail if tests don't pass
