# MHC Portal — Agent Guardrails & Engineering Conventions

This file is the authoritative workspace rule set for `markjsjordan/mhc-portal`. Keep it concise (under Antigravity's 24 KB rule cap) and grounded in implemented code.

---

## 1. Repository Identity & Isolation (CRITICAL)

- **Active repository:** `markjsjordan/mhc-portal` (local checkout `/Users/markjordan/mhc-portal`, production `https://mhc-family-portal.vercel.app`).
- **NEVER touch `~/folk-care`:** `folk-care` is an abandoned legacy repository. Never read from it as a source of truth, edit files in it, commit to it, or cite its paths in tickets.
- **Verify target before any write:** Run `git rev-parse --show-toplevel` and `git remote -v` before editing files or running git commands. Always use absolute paths for cross-worktree operations.
- **Legacy workspace package names:** Package manifests inside this repo still use `@folkcare/*` scope names (e.g., `@folkcare/web`, `@folkcare/app`, `@folkcare/core`). This is expected internal naming and does **not** mean you are in the wrong repo.

---

## 2. Tech Stack & ESM Architecture

- **Monorepo:** Turborepo + npm workspaces (`packages/*`, `verticals/*`), **ES Modules everywhere** (`"type": "module"`), **Node `22.x`**, **npm `10.9.4`**.
- **Frontend (`packages/web`, `@folkcare/web`):** React 19 + Vite 7 + TypeScript (strict) + Tailwind CSS v4 + shadcn/ui + React Router v7 + TanStack Query + Zustand.
- **Backend (`packages/app`, `@folkcare/app` & `api/index.ts`):** Express 5 API deployed to **Vercel Serverless Functions**, backed by **PostgreSQL (Neon)** via `packages/core` and domain packages under `verticals/*`.
- **Testing:** Vitest (unit, component, and Supertest API route tests) + Playwright (E2E & visual regression).

### Non-Negotiable ESM & TypeScript Rules

- Always use `import`/`export` syntax; never introduce `require()` or `module.exports`.
- Include `.js` extensions on relative imports in TypeScript files under `packages/core`, `packages/app`, and `verticals/*` (e.g. `import adminRouter from './admin.js';`).
- Never change `"type": "module"` or `"engines": { "node": "22.x" }` in `package.json`.
- Zero new `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, or unsafe `as any` casts in production code.

---

## 3. Branching, Git & Pre-Commit Rules

### Core Branches

| Branch | Environment | Purpose |
| --- | --- | --- |
| `develop` | Integration | Default PR target for completed feature/fix branches |
| `preview` | Vercel Preview (RC Staging) | Release-candidate staging synced from `develop` for human review |
| `production` | Vercel Production (Live) | Live portal (`https://mhc-family-portal.vercel.app`) — **HUMAN GATE** |

There is **no `main` branch** in this repository.

### Branching Rules

- Cut all work branches off `origin/develop` (or `origin/preview` for urgent preview-targeted RC fixes):
  - Features: `feat/wdvf<id>-<short-slug>` or `feature/<short-slug>`
  - Bug fixes: `fix/wdvf<id>-<short-slug>`
  - Maintenance/infra: `chore/<short-slug>`
- **NEVER push directly to `production`, `preview`, or `main`.** All changes must enter via a Pull Request with passing CI checks.
- **Use isolated Git worktrees** (`git worktree add --detach <path> origin/develop`, then `git checkout -b <branch>`) when running concurrent workers so the main checkout stays clean.
- **NEVER bypass pre-commit hooks:** `--no-verify` and `-n` are strictly forbidden. The Husky pre-commit hook runs `./scripts/brief-check.sh` (scoped Turbo lint, typecheck, test, and build) under Node `22.x`.

---

## 4. CI, Verification & Deploy Triggers

### Local Quality Gates (Scoped First)

Run tightly scoped checks against modified packages during development (under Node 22):

```bash
npx turbo run lint --filter=@folkcare/web
npx turbo run typecheck --filter=@folkcare/web
npm --workspace=packages/web test -- <path/to/test>
npx turbo run build --filter=@folkcare/web
```

### Bug-to-Regression-Test Gate (Mandatory)

Any ticket tagged `bug` or returning from a `VERDICT: FAIL` QA cycle **cannot** advance to `review` without an automated regression test that:

1. Fails on the base commit (`origin/develop` or `origin/preview`) before the fix.
2. Passes on `HEAD` with the fix applied.

Prefer the lowest test level that reliably reproduces the defect: Vitest unit/component → Vitest API/route → Playwright E2E.

### On-Demand Deployments (GitHub Actions)

Deployments are **on-demand only** via `.github/workflows/deploy.yml` (`workflow_dispatch`):

```bash
# Deploy preview (RC staging)
gh workflow run deploy.yml --ref preview -f environment=preview

# Deploy production — REQUIRES EXPLICIT HUMAN GATE APPROVAL
gh workflow run deploy.yml --ref production -f environment=production
```

### Deployment Safety Rules

- **NEVER seed preview or production databases:** Migrations in `deploy.yml` are schema-only (DDL). `packages/core/src/service/seed-guard.ts` blocks seeding on protected environments — never re-add `db:seed*` to CI/deploy workflows.
- **Browser verification required:** A `curl 200` on `/login` or `/health` does **not** prove the React SPA renders. Verify `/login` and changed routes in a real browser (Antigravity `browser` subagent or Playwright) and confirm `#root` mounts with zero uncaught console errors.
- **HUMAN GATE before production:** Never merge to `production` or trigger `environment=production` without explicit human RC sign-off on `preview`.

---

## 5. HIPAA, Security & Home Healthcare Compliance

- **HIPAA-safe logging (MANDATORY):** Never log ePHI or PII (client/patient names, DOB, SSN, Medicaid/Medicare IDs, diagnoses, visit notes, addresses, phone numbers, emails, raw request bodies, JWTs, or API keys) to `console.*`, Sentry, or server logs. Log only opaque IDs, error codes, and sanitized operational metadata.
- **Authentication & RBAC:** Every protected API route must enforce the real JWT-verifying `AuthMiddleware.requireAuth` (never spoofable `X-User-*` headers) plus explicit role/permission checks (`requireRole` or `PermissionService.requirePermission`).
- **Audit trails (45 CFR § 164.312(b)):** Preserve immutable append-only audit logging for PHI access, impersonation, and administrative actions.
- **Secrets hygiene:** Never commit tokens, credentials, or `.env` files. Local tokens live in `~/.secrets.txt` (machine-local, gitignored); CI/Vercel secrets live in GitHub Actions and Vercel project settings. Never echo secret values in logs, PR descriptions, or ClickUp comments.
- **Domain compliance:** Enforce federal HIPAA Privacy/Security Rules, 21st Century Cures Act EVV mandates, and applicable state home health statutes (e.g., TX HHSC 26 TAC §558, FL AHCA 59A-8). Push back if a ticket conflicts with regulatory requirements.

---

## 6. ClickUp Factory & Subagent Workflow

- **ClickUp Workspace:** `90144918710` | **List:** `1000400000012236` | **API:** v2 (`https://api.clickup.com/api/v2/`).
- **Live board statuses (exact lowercase strings):** `backlog` → `staged` → `in progress` → `review` → `merged` → `done` → `complete`.
- **Custom subagents (`.agents/agents/`):**
  - `architect` — Reads `wdvf*` ticket, audits schema/permissions/patterns, writes implementation plan artifact.
  - `implementer` — Cuts `feat/wdvf*` or `fix/wdvf*` branch off `origin/develop`, implements code + tests, passes hooks, pushes branch.
  - `qa` — Verifies UI in Antigravity's browser, checks tests/console/network, posts structured ClickUp `VERDICT`, updates status, opens PR.
- **Orchestrator SOP:** Load `.agents/skills/clickup-factory/SKILL.md` when polling ClickUp and dispatching the 3-stage pipeline.
