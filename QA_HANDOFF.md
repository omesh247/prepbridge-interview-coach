# PrepBridge — QA handoff | 28 December 2026

**Status:** core deployed workflow verified; patched source passes unit/contract tests. The patch has **not** been deployed or verified against the real Gemini service. A fresh browser regression test is required before submitting. Deadline per hackathon deck: 28 Dec, 10:00 AM IST. One submission per person; video maximum five minutes.

## 1. Live deployment evidence (original application)

Tested anonymously at https://prepbridge-interview-coach.vercel.app/ using built-in Data Analyst sample, not a real candidate's private resume.

| Test | Observed outcome |
| --- | --- |
| Open public website | Pass, no login wall |
| Missing target role | Pass, inline validation |
| Data Analyst preset | Pass, role/resume/JD populated |
| Live Gemini analysis | Pass; match 72/100, 8 matched skills, 8 gaps, 3 bullet rewrites and 6 tailored questions in this run |
| Blank mock answer | Pass; asks for at least 8 words |
| Coach hint | Pass, context-specific |
| Typed mock answer | Pass, 7.2/10, four subscores, strengths, improvements, model answer and follow-up |
| Readiness sheet | Pass; 1/6 answered displayed, 72% estimate; misleading “Ready to walk in confidently” label identified |
| Action checklist and history | Pass; checked item, answer and score survived reload |
| Light/dark | Pass on desktop; reverted test theme to light |
| Copy Summary | Pass, clipboard contained report |
| Real PDF/DOCX resume imports, real microphone, offline fallback in deployed version, PDF printing and JSON transfer | Not exercised on the deployed app |
| Phone layout | Not verified on a physical phone |

## 2. Issues and changes in this patch

| Priority | Finding | Fix |
| --- | --- | --- |
| High | Gemini rewrite introduced unsupported CTEs/window functions, a 12-month duration, and marketing outcomes into sample resume. | Stronger grounded instructions; original bullet must occur in resume; reject obvious unsupported numeric or curated skill additions or ownership inflation; fallback no longer promotes invented achievements. Show verification reminder. These checks cannot guarantee that every semantic claim is true. |
| High | Readiness said “ready” after just one question, and could show a score with no practice. | No estimate until a question is scored, partial results explicitly provisional, complete labels based on score; disclose 45/55 practice formula and that it is not a hiring prediction. |
| High | Public API accepted client-supplied arbitrary system/user prompts and had no code-level rate limiting. | Server-owned prompts from structured request data; valid actions, length limits, output caps, bounded provider/client request timeouts, sanitized errors, best-effort per-instance limiter. No distributed quota guarantee. |
| Medium | AI JSON could have zero or too few usable questions, or fabricated default scores when fields missing. | Require six unique questions and four score breakdown fields, validate answer scoring and fall back on malformed responses. |
| Medium | Import checked only for role and analysis; malformed backup could persist then crash. | Validate session shape, arrays, unique question IDs, numeric score bounds, text limits, and maximum file size before saving. |
| Medium | User might change draft while its AI score was in flight or edit after scoring, leaving outdated score. | Invalidate old score when answer changes; don't overwrite changed or removed session; avoid rendering a different session. |
| Medium | Data-sharing message described browser-local extraction and saving but did not explain cloud AI. | Explicit notice before sending resume/JD/answer text to provider, advise removal of sensitive details. |
| Medium | Unbounded file parsing. | Reject empty and >10MB files; preserve PDF line breaks where available; user-visible text input limits. |
| Low / recommendation | Hidden mobile layout issues possible, voice callback may write to another question after navigating. | Defensive wrapping/min-width rules; guard stale voice result callbacks. Real phone/voice testing still required. |

## 3. Verification of the patched source

- `node --check` passed for app.js, engine.js, ai-prompts.js and api/ai.js.
- `node tests/qa-unit.mjs`: **15 test groups passed**, using local engine and mocked provider calls. Tests include all three sample decks, file limits and TXT extraction, no-JD workflow, evidence-based rewrite rejection, malformed AI fallback, rate-limit fallback, local coaching, readiness states, session import validation, structured server requests, server output caps, sanitized errors and per-instance rate limiting.
- Browser suite provided at `tests/qa-smoke.mjs`, **not run successfully** here because a local Chromium binary was missing and the cloud browser did not allow a file:// local preview. No claim of patched UI/browser/mobile/PDF test success.
- Real production AI with the new structured server endpoint and provider token limits must be retested after Vercel redeploy.
- No changes to GitHub or Vercel have been performed. The package is a separate local copy of public main (8eeca33 as observed during review).

## 4. Deploy without breaking the current submission URL

1. Make a backup/commit of the current local Antigravity project.
2. Extract this zip into a separate folder. Copy the updated app.js, engine.js, index.html, styles.css, api/ai.js, **new ai-prompts.js**, package.json and README.md into the project root; retain the api folder. The server and browser changes must ship together, since the request structure changed. Do not upload any .env or secret keys.
3. Run `npm test`. Optional: in a development environment with Playwright and installed Chromium, run `npm run test:browser`.
4. Commit/push the updated files to the existing GitHub repo; allow Vercel to redeploy. Keep GEMINI_API_KEY in Vercel's server environment; do not reveal it in Loom or logs.
5. Test the live URL in a fresh incognito window: choose Data Analyst sample, click Analyze, wait for **Live AI · Gemini**, check actual rewrites and 6 questions, answer one question, confirm scoring, open readiness and confirm provisional 1/6. Refresh, open History, verify persistence.
6. Confirm on a phone and try a synthetic TXT/PDF/DOCX file, permission-denied microphone behavior, print/save PDF and JSON export/import. Test with JD blank, and a deliberately short answer. Verify the public URL opens without credentials.
7. If live Gemini falls back unexpectedly, investigate provider/quota/timeouts and use your previous known-good deployment only if necessary. Re-run after any fixes.
8. Do not claim “100% accurate ATS score”, “no hallucinations”, “guaranteed interview readiness”, or “fully private AI processing”. The AI estimate supports practice; it does not predict hiring.

## 5. Loom recording and submission

**Use the Data Analyst sample**, which was verified in the original live app. Rehearse on the final deployment and keep a saved test session ready as a transparent backup if live AI is slow. Do not present a fallback result as live AI.

Suggested 4:30–4:50 demonstration:

- **0:00–0:30** — “Hi, I'm [your name]. I built PrepBridge for job seekers and career switchers. Generic interview questions often miss the specific gap between a person's experience and a target job. PrepBridge turns a resume and target role into an actionable practice plan.”
- **0:30–1:35** — Show the setup, built-in Data Analyst sample and job description; click Analyze. While the real AI loads, explain that the app compares documented skills to role requirements and constructs questions. Show the match estimate, matched strengths, missing experimentation/retention skills, intro and verified bullet suggestions.
- **1:35–2:55** — Start mock interview, select a gap question and show hint. Type an honest answer about how you would design an A/B test; click coaching feedback. Read score, strengths, one improvement and follow-up. Emphasize honest experience, not invented skills or results.
- **2:55–3:50** — Open Readiness Sheet. Show provisional progress and categories, action checklist, history and print/save controls. Switch theme if time. Show responsive display only if you've verified it.
- **3:50–4:30** — Explain Gemini performs real analysis and coaching, with local fallback for service issues. Your next step could be optional cloud sync, a conversational follow-up interviewer and progress tracking. Thank the judges.
- If the actual AI response takes longer, shorten the optional theme/history segment. Do not exceed five minutes. You can pre-run the sample and demonstrate the saved result after explaining it if latency is unpredictable.

Submission: Career and business → Resume-to-Interview Coach; product PrepBridge; public app link above; public Loom link (test incognito); concise target user, problem, product, AI and tools used. The plan document is optional according to the session transcript, but the slide deck lists it, so include it if available. LMS form allows one submission. Confirm the 10:00 AM IST deadline in the LMS and submit only after the final checks.
