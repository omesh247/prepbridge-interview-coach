# PrepBridge — AI Resume-to-Interview Coach

Turn any resume and target job description into a tailored gap report, upgraded resume bullets, a live voice-enabled mock interview coach, and a printable Interview Readiness Sheet.

## Key Features
- **Resume Upload & 1-Click Samples**: Upload PDF, DOCX, TXT, or MD resumes (parsed privately in the browser), paste text directly, or try 3 built-in role presets (*Product Manager*, *Data Analyst*, *Frontend Engineer*).
- **Match & Gap Report**: Animated estimated resume-to-role match score ring (0–100), 4-pillar breakdown (*Keyword Fit*, *Quantified Impact*, *Role Alignment*, *Clarity & Structure*), matched strengths vs. missing keywords, 30-second intro pitch, likely interview traps, and Before → After resume bullet rewrites with 1-click Copy.
- **Interactive Mock Interview Coach**: 6 role- and resume-anchored questions, live **STAR framework detector**, **voice dictation** (Web Speech API in Chrome/Edge), optional 2-minute pace timer, coach hints, AI score (/10), sub-scores, strengths/improvements, upgraded model answer, and follow-up probes.
- **Interview Readiness Sheet**: KPI dashboard, category performance chart, interactive pre-interview checklist, expandable Q&A review, JSON export/import, and clean **Print / Save PDF** view.
- **Zero-Break AI Architecture**:
  1. Uses your secret server-side `GEMINI_API_KEY` (or `OPENAI_API_KEY`) via Vercel serverless proxy `/api/ai` so judges get live AI with zero setup.
  2. Supports optional browser-side BYOK key entry in **Settings**.
  3. Includes an honest **Instant Local Analysis** fallback if no key is configured or rate limits hit — the core flow can continue locally.
- **Saved Sessions**: Auto-saves prep history in `localStorage` with import/export JSON backup and Dark Mode toggle.

## Deploy Free to Vercel in 3 Minutes (Recommended)

1. **Create a free GitHub repo** (e.g., `prepbridge-interview-coach`) and upload this folder's files (keep the `api/ai.js` folder intact!).
   - Or via terminal:
     ```bash
     git init
     git add .
     git commit -m "Initial commit: PrepBridge AI Resume-to-Interview Coach"
     git branch -M main
     git remote add origin https://github.com/YOUR_USERNAME/prepbridge-interview-coach.git
     git push -u origin main
     ```
2. **Import into Vercel** at [vercel.com](https://vercel.com) → **Add New → Project** → select your GitHub repo → click **Deploy**. (No build command or install needed!)
3. **Enable Live AI for Judges (Free!)**:
   - Get a free Gemini API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
   - In Vercel → your project → **Settings → Environment Variables**.
   - Add Name: `GEMINI_API_KEY`, Value: *your key* → **Save**.
   - Go to **Deployments** → click `...` on the latest deploy → **Redeploy**.
   - Now every judge who opens your URL gets **Live AI · Gemini** automatically (and your server key is not sent to the browser).

## Project Structure
- `index.html` — App shell & 4-step workflow UI
- `styles.css` — Responsive light/dark design system & `@media print` sheet
- `engine.js` — File parsers, sample presets, AI client, JSON normalizers, local heuristic engine
- `app.js` — State, persistence, voice dictation, timer, UI rendering
- `api/ai.js` — Zero-dependency Vercel serverless proxy for Gemini / OpenAI
- `vercel.json` — Vercel routing & function timeout config
## QA update (local patch, 28 Dec 2026)

- The server API now accepts structured `analyze` / `evaluate` payloads, constructs prompts on the server, caps output, validates inputs, sanitizes provider errors and uses bounded request timeouts. It includes a best-effort rate limiter (20 requests per client per 5 minutes and 120 per function instance); it is **not** a distributed or billing-grade limit. Configure platform-level rate limiting and provider quotas before broad public use.
- Resume text and answer text are processed by the selected AI provider in live mode; resumes are not uploaded as raw files. Remove sensitive contact information. Sessions and optional browser API keys are stored locally; avoid entering personal keys on shared devices.
- Readiness is a practice estimate, not an ATS or hiring prediction. No readiness score is shown before practice; partial scores are provisional.
- Suggested rewrites preserve source evidence and reject obvious unsupported numerical or known-skill additions. AI may still make semantic mistakes, so users should verify every claim.
- Run `npm test` for the dependency-free tests. To run the optional Chromium browser suite, install Playwright in your own development environment, install its Chromium browser, then run `npm run test:browser`.
- See `QA_HANDOFF.md` for exactly what was tested and the redeployment checklist.
