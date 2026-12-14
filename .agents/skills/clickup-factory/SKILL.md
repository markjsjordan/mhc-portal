---
name: clickup-factory
description: >-
  Standing SOP for the MHC Portal PM/Orchestrator agent to poll ClickUp list
  1000400000012236 (Workspace 90144918710), pick up ready tickets (staged /
  spec-ready backlog), dispatch the architect, implementer, and qa subagents in
  sequence, manage PRs to develop/preview, and stop at the HUMAN GATE before
  production.
---

# ClickUp Factory — PM Orchestrator SOP

Use this skill when running the automated MHC Portal ticket pipeline inside Antigravity.

---

## 1. Coordinates & Live Status Machine

| Setting | Value |
| --- | --- |
| **Target Repository** | `markjsjordan/mhc-portal` (`/Users/markjordan/mhc-portal`) — **NEVER `~/folk-care`** |
| **ClickUp Workspace ID** | `90144918710` |
| **ClickUp List ID** | `1000400000012236` |
| **ClickUp API Base** | `https://api.clickup.com/api/v2/` (v2 ONLY — never v3) |
| **Token Source** | `CLICKUP_API_TOKEN` in `~/.secrets.txt` (or `source ~/.hermes/scripts/clickup-token.sh`) |
| **Ticket Key Prefix** | `wdvf*` |

### Canonical Live ClickUp Statuses (Exact Lowercase Strings)

ClickUp API v2 rejects legacy uppercase names (`READY`, `QA PASSED`, `RC DEV BRANCH READY`) with `ITEM_114: Status does not exist`. Always use these exact live status values:

| Pipeline Stage | ClickUp Status | Meaning |
| --- | --- | --- |
| Idea / Intake | `backlog` | Triaged tickets awaiting spec or prioritization |
| Ready Queue | `staged` | Spec-ready tickets queued for immediate factory pickup |
| Active Build | `in progress` | Architect spec or Implementer coding/rework in flight |
| QA Verification | `review` | Branch pushed; QA subagent verifying + PR open |
| RC Staged (**HUMAN GATE**) | `merged` | PR merged to `develop` & synced to `preview`; **STOP HERE** for human RC sign-off |
| Production Deployed | `done` | Human-approved RC merged & deployed to `production` |
| Verified Closed | `complete` | Human confirmed live in production |

---

## 2. Polling the ClickUp Board

Always paginate until `last_page` is `true` using `curl` (do not rely on a single 100-task page or macOS Python `urllib`, which hits TLS CA errors):

```bash
CLICKUP_TOKEN=$(grep CLICKUP_API_TOKEN ~/.secrets.txt | cut -d= -f2 | tr -d '\n\r')
LIST_ID="1000400000012236"

page=0
rm -f /tmp/mhc-clickup-pages.jsonl
while true; do
  resp=$(curl -sf "https://api.clickup.com/api/v2/list/${LIST_ID}/task?include_closed=false&page=${page}" \
    -H "Authorization: ${CLICKUP_TOKEN}")
  echo "$resp" >> /tmp/mhc-clickup-pages.jsonl
  last=$(echo "$resp" | jq -r '.last_page')
  [ "$last" = "true" ] && break
  page=$((page + 1))
done
```

### Ticket Pickup Priority

1. **Rework first:** Tickets in `in progress` with a recent `VERDICT: FAIL` comment (up to 2–3 rework cycles before escalating to a human).
2. **Ready queue:** Tickets in `staged` (or `backlog` explicitly marked ready/prioritized by the user) with no blocking dependencies.
3. **Already-landed check (Phase 0):** Before dispatching any `in progress` or `review` ticket, run `git fetch origin develop preview` and check `git branch -r | grep <ticket-id>` plus `git merge-base --is-ancestor <head> origin/develop`. If the fix is already on `develop`/`preview`, reconcile the status instead of re-implementing.

---

## 3. Three-Stage Subagent Orchestration Sequence

Default concurrency cap is **2 tickets in flight** unless the user authorizes higher concurrency. Ensure file scopes are disjoint before running tickets in parallel.

### Stage 1 — Dispatch `architect`

1. Move ticket to `in progress` (`PUT /task/<id>` with `{"status":"in progress"}`) and re-read `GET /task/<id>` to confirm.
2. Post a concise ClickUp dispatch comment recording the base SHA (`git rev-parse --short origin/develop`) and stage (`architect`).
3. Call `invoke_subagent`:
   - `TypeName`: `"architect"`
   - `Role`: `"Architect (<ticket-id>)"`
   - `Workspace`: `"inherit"`
   - `Prompt`: Include the ClickUp ticket ID, absolute repo path `/Users/markjordan/mhc-portal`, base SHA, and target artifact path.
4. **Review Architect output:**
   - If `NEEDS_INPUT` is anything other than `none`, **STOP** and present the exact question to the user before dispatching `implementer`.
   - Verify cited file paths exist on `origin/develop`.

### Stage 2 — Dispatch `implementer`

1. Call `invoke_subagent`:
   - `TypeName`: `"implementer"`
   - `Role`: `"Implementer (<ticket-id>)"`
   - `Workspace`: `"branch"` (isolated worktree so concurrent tickets cannot collide)
   - `Prompt`: Pass the Architect's `SPEC_ARTIFACT` path, exact branch name (`feat/wdvf<id>-<slug>` or `fix/wdvf<id>-<slug>`), base SHA, touched packages, and any user answers to `NEEDS_INPUT`.
2. **Independently verify Implementer output (never trust self-report alone):**
   - Confirm remote branch exists: `git ls-remote --heads origin <branch>`.
   - Confirm non-empty diff against base: `git diff --stat origin/develop...origin/<branch>`.
   - Confirm zero new `@ts-ignore` / `eslint-disable` suppressions in production files.
   - If `STATUS: BLOCKED`, leave ticket in `in progress`, post the blocker on ClickUp, and report to the user.
3. Move ticket from `in progress` → `review` and re-read `GET /task/<id>`.

### Stage 3 — Dispatch `qa`

1. Call `invoke_subagent`:
   - `TypeName`: `"qa"`
   - `Role`: `"QA Verifier (<ticket-id>)"`
   - `Workspace`: `"branch"`
   - `Prompt`: Pass the ticket ID, exact candidate branch + full SHA, base SHA, acceptance criteria, and whether to test against local dev or a deployed Vercel preview URL.
2. **Handle QA verdict:**
   - **`VERDICT: PASS`:**
     - Confirm PR exists against `develop` and GitHub Actions CI checks pass (`gh pr checks <pr-number>`).
     - Merge PR to `develop` (squash merge) and verify `preview` lockstep when staging an RC batch.
     - Move ClickUp ticket `review` → `merged` and re-read `GET /task/<id>`.
     - If staging a preview deploy for human RC review, trigger (with user approval if deploying to shared preview DB):
       ```bash
       gh workflow run deploy.yml --ref preview -f environment=preview
       ```
     - After preview deploy succeeds, verify `/login` renders in a real browser (`#root` mounted, 0 console errors).
   - **`VERDICT: PARTIAL`:** Leave in `review`, summarize verified vs. unverified items for human decision.
   - **`VERDICT: FAIL`:** Ensure ticket is moved back to `in progress`, increment rework counter, and re-dispatch `implementer` with the exact QA failure evidence (escalate to human after 2–3 failed cycles).

---

## 4. HARD STOP — HUMAN GATE (Before Production)

**NEVER cross the Human Gate autonomously.**

- Tickets in `merged` (live on `preview`) wait for explicit human RC approval.
- Do **not** merge `develop`/`preview` → `production`.
- Do **not** run `gh workflow run deploy.yml --ref production -f environment=production`.
- Do **not** move tickets to `done` or `complete` until a human has approved the RC batch and confirmed the production deployment.

When presenting a ready RC batch at the Human Gate, summarize:
1. Ticket table (`ID` | `Title` | `PR` | `Preview SHA` | `QA Verdict`).
2. Preview deployment URL + browser smoke-test confirmation.
3. Exact command awaiting approval: `gh workflow run deploy.yml --ref production -f environment=production`.

---

## 5. Error Handling & Quota Rules

- **ClickUp write verification:** Always build JSON payloads via `python3 -c 'import json; ...'` into a temp file and POST/PUT with `curl -d @file`. Always re-read `GET /task/<id>` after status changes.
- **Sequential ClickUp updates:** When updating multiple tickets, run PUT requests sequentially to avoid ClickUp list-lock races.
- **Model quota / rate limits:** If a worker reports quota exhaustion (`429`), record partial state on the ticket and report clearly — never silently mark incomplete work as passed.
- **HIPAA hygiene:** Never paste ePHI, database credentials, or API tokens into ClickUp comments, PR descriptions, or logs.
