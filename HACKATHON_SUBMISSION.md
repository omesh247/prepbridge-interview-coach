# PrepBridge — Hackathon Submission Kit

> Replace any `[bracketed placeholders]` before submitting on your LMS. **Deadline: Monday, Dec 28, 2026, 10:00 AM IST (Sun, Dec 27, 11:30 PM EST).**

---

## 1. LMS Submission Form Answers (Copy & Paste)

- **Category / Product Idea:** Career and business → **Resume-to-Interview Coach**
- **Product Name:** **PrepBridge**
- **Who are you solving it for? (Target User):**
  Final-year students, career switchers, and mid-level professionals applying to competitive roles who don't know which exact gaps in their resume interviewers will probe and want structured mock practice instead of generic question lists.
- **Problem Statement:**
  Job seekers repeatedly send resumes and walk into interviews unprepared for the specific follow-up traps, missing keywords, and weak unquantified bullets on their *own* resume. Generic chat tools lose structure, don't score answers systematically, and don't track progress across roles.
- **What does your product do?**
  PrepBridge takes a candidate's resume (PDF, DOCX, TXT, or pasted text) plus a target job description and runs a 4-step flow:
  1. **Match & Gap Report:** estimated resume-to-role match score (0–100), 4-pillar breakdown, matched vs. missing keywords, a tailored 30-second intro pitch, likely interview traps, and Before → After resume bullet rewrites.
  2. **Live Mock Interview Coach:** Generates 6 tailored questions anchored directly to the candidate's resume and job gaps, with voice dictation (Web Speech API), a live STAR-framework coverage checker, a 2-minute pace timer, and optional coach hints.
  3. **Actionable AI Scoring:** Grades each answer out of 10 across Relevance, STAR Structure, Evidence/Metrics, and Clarity — returning strengths, sharp improvements, an upgraded model answer grounded in the candidate's resume, and a realistic follow-up probe.
  4. **Interview Readiness Sheet:** Tracks overall readiness, category performance, an interactive pre-interview checklist, full Q&A review, JSON session backup/history, and a printable PDF cheat sheet.
- **Where have you used AI?**
  - **Resume-to-JD Gap Analysis & Question Generation:** Uses Google Gemini (configured Flash model) via a secure Vercel serverless proxy (`/api/ai`) to evaluate resume fit, extract concrete interview traps, suggest clearer resume bullets with evidence-preserving instructions and validation, and craft 6 resume-specific questions.
  - **Answer Coaching & Evaluation:** Uses Gemini to grade candidate responses on STAR structure, evidence, relevance, and clarity, rewrite answers grounded in the user's actual background, and generate interviewer follow-up questions.
  - **Resilience:** Includes a smart local heuristic fallback so the core workflow can continue locally if an API limit is hit or someone runs it offline without a key.
- **Tools Used:**
  - Google Gemini API via Google AI Studio
  - HTML5, CSS3, Vanilla JavaScript (zero-build, mobile-first, dark/light mode)
  - Web Speech API (browser voice dictation), pdf.js & mammoth.js (client-side PDF/DOCX parsing)
  - GitHub & Vercel (hosting + secret serverless `/api/ai` proxy)
  - Browser `localStorage` + JSON export/import (session history persistence)
- **Live Product URL:** `https://prepbridge-interview-coach.vercel.app/`
- **Demo Video Link (Max 5 min, Public!):** `[Paste your Loom link or public Google Drive link here]`
- **Plan Doc Link (Optional):** `[Optional Google Doc link]`

---

## 2. Under-5-Minute Loom Demo Script (~3 min 45 sec — sweet spot!)

*(Record your screen + voice — human narration scores higher than AI voiceover!)*

- **[0:00 – 0:30] Who it's for & the problem**
  > "Hi! I built **PrepBridge**, an AI Resume-to-Interview Coach for students, career switchers, and mid-level professionals. Most candidates prepare with generic interview lists and get blindsided by the *exact gaps* in their own resume. PrepBridge bridges the gap from resume to interview readiness in one structured 4-step workflow."

- **[0:30 – 1:15] Step 1 → Step 2: Upload, Match & Gaps**
  > "Here on Step 1, you can upload a PDF, DOCX, or TXT resume—or paste it—alongside a job description. Let me click the **Product Manager** sample preset and run **Analyze & Build My Prep Plan**. *(wait for actual result; in QA the request took tens of seconds)* Instantly we get a Match Score ring, a 4-pillar breakdown, Matched Strengths vs. Missing Keywords, a custom 30-second intro pitch, likely interview traps, and **Before → After bullet upgrades** with 1-click Copy."

- **[1:15 – 2:35] Step 3: Live AI Mock Interview**
  > "Now I click **Start Mock Interview**. On the left are 6 questions anchored directly to my resume claims and biggest JD gaps. Let's pick a question—notice the **coach hint**, the **2-minute pace timer**, and the **live STAR coverage chips** that light up as I answer. I can type or click **Speak Answer** to dictate. *(type or dictate a brief answer, click Get Coaching Feedback)* Now Gemini scores it out of 10 across Relevance, STAR Structure, Evidence, and Clarity, highlights what worked, what to sharpen, gives me an upgraded model answer, and even asks a realistic follow-up probe."

- **[2:35 – 3:15] Step 4: Readiness Sheet, Persistence & Mobile**
  > "Moving to **Readiness Sheet**, PrepBridge aggregates my Match Score and Mock Average into an overall readiness dashboard, breaks down performance by category, saves an interactive checklist, and lets me **Print / Save as PDF** or download JSON. Everything auto-saves in **History**, supports **Dark Mode**, and has a responsive layout; verify on a real phone before recording—all hosted free on Vercel with my Gemini key protected on the server."

- **[3:15 – 3:45] What I'd build next**
  > "Next, I'd add optional **Supabase** cloud sync so candidates can practice seamlessly across laptop and phone, a **live back-and-forth AI voice interviewer mode**, and multi-round interview history charts to track improvement week over week. Thanks for watching!"

---

## 3. Plan Doc Summary (Optional Upload)
- **Target User:** Job seekers & career switchers targeting competitive roles.
- **Must-Have Features Shipped (MVP):**
  1. Resume upload (PDF/DOCX/TXT) + JD matcher + 3 sample presets
  2. Match score, strengths/gaps, interview traps, bullet rewrites, intro pitch
  3. 6-question tailored mock interview with voice input, timer, STAR check & AI grading
  4. Readiness dashboard, persistent session history, printable PDF prep sheet
- **Could-Have (Next Iteration):** Supabase cloud auth/sync, real-time voice follow-ups, analytics trend charts across weeks.