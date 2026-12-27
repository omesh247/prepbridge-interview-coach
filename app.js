/**
 * PrepBridge — Main Application Controller
 */
(function () {
  'use strict';

  const STORAGE_KEYS = {
    sessions: 'prepbridge_sessions_v1',
    currentId: 'prepbridge_current_id_v1',
    settings: 'prepbridge_settings_v1',
    theme: 'prepbridge_theme_v1',
  };

  const DEFAULT_CHECKLIST = [
    'Review your 30-second intro pitch aloud twice until natural.',
    'Verify every suggested resume claim; add real metrics only when you have evidence.',
    'Prepare 1 concrete example for your top missing keyword / gap.',
    'Have 3 thoughtful questions ready to ask the hiring manager at the end.',
    'Check microphone, lighting, and keep this Prep Sheet open as a quick reference.',
  ];

  const RING_CIRCUMFERENCE = 2 * Math.PI * 64; // 402.12

  const state = {
    step: 'setup',
    sessions: [],
    currentSessionId: null,
    activeQuestionIndex: 0,
    analyzing: false,
    scoring: false,
    settings: { provider: 'gemini', apiKey: '' },
    serverStatus: { configured: false, provider: null, available: false },
    timer: { running: false, seconds: 0, intervalId: null },
    voice: { recognition: null, recording: false },
  };

  // ---- DOM Helpers ----
  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDate(ts) {
    try {
      return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ts));
    } catch (_) {
      return '';
    }
  }

  function toast(message, type = 'info') {
    const container = $('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      el.style.transition = '220ms ease';
      setTimeout(() => el.remove(), 240);
    }, 3200);
  }

  async function copyText(text, successMsg = 'Copied to clipboard!') {
    try {
      await navigator.clipboard.writeText(text);
      toast(successMsg, 'success');
    } catch (_) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      toast(successMsg, 'success');
    }
  }

  function getCurrentSession() {
    return state.sessions.find((s) => s.id === state.currentSessionId) || null;
  }

  // ---- Persistence ----
  function loadState() {
    try {
      const rawSessions = localStorage.getItem(STORAGE_KEYS.sessions);
      state.sessions = rawSessions ? JSON.parse(rawSessions) : [];
      if (!Array.isArray(state.sessions)) state.sessions = [];
    } catch (_) {
      state.sessions = [];
    }

    try {
      const rawSettings = localStorage.getItem(STORAGE_KEYS.settings);
      if (rawSettings) {
        const parsed = JSON.parse(rawSettings);
        state.settings = {
          provider: parsed.provider === 'openai' ? 'openai' : 'gemini',
          apiKey: String(parsed.apiKey || ''),
        };
      }
    } catch (_) {}

    const savedId = localStorage.getItem(STORAGE_KEYS.currentId);
    if (savedId && state.sessions.some((s) => s.id === savedId)) {
      state.currentSessionId = savedId;
    }

    const savedTheme = localStorage.getItem(STORAGE_KEYS.theme);
    const preferredTheme = savedTheme || (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    applyTheme(preferredTheme);
  }

  function saveSessions() {
    try {
      localStorage.setItem(STORAGE_KEYS.sessions, JSON.stringify(state.sessions));
      if (state.currentSessionId) {
        localStorage.setItem(STORAGE_KEYS.currentId, state.currentSessionId);
      } else {
        localStorage.removeItem(STORAGE_KEYS.currentId);
      }
    } catch (_) {
      toast('Storage full — consider deleting old sessions.', 'error');
    }
    updateHistoryCount();
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(state.settings));
    } catch (_) {}
    updateEngineStatusUI();
  }

  function updateHistoryCount() {
    $('historyCount').textContent = String(state.sessions.length);
  }

  // ---- Theme ----
  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    $('themeIconSun').style.display = isDark ? 'block' : 'none';
    $('themeIconMoon').style.display = isDark ? 'none' : 'block';
    localStorage.setItem(STORAGE_KEYS.theme, isDark ? 'dark' : 'light');
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme');
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  }

  // ---- Engine Status UI ----
  function getEngineBadgeInfo() {
    if (state.settings.apiKey.trim()) {
      const name = state.settings.provider === 'openai' ? 'OpenAI' : 'Gemini';
      return { live: true, label: `Live AI · ${name}`, detail: `Using your browser ${name} API key (stored locally only).` };
    }
    if (state.serverStatus.configured) {
      const name = state.serverStatus.provider === 'openai' ? 'OpenAI' : 'Gemini';
      return { live: true, label: `Live AI · ${name}`, detail: `Connected to server-hosted ${name} API — zero setup required!` };
    }
    return { live: false, label: 'Instant Mode', detail: 'No API key detected. Smart Local Analysis is active — add a free Gemini key for deep AI coaching.' };
  }

  function updateEngineStatusUI() {
    const info = getEngineBadgeInfo();
    const pill = $('engineStatusBtn');
    pill.classList.toggle('live', info.live);
    $('engineStatusLabel').textContent = info.label;

    const modalBanner = $('modalServerStatus');
    modalBanner.className = `mode-banner ${info.live ? 'live' : 'local'}`;
    modalBanner.textContent = info.detail;
  }

  // ---- Navigation / Stepper ----
  function setLoading(isLoading, title = '', subtitle = '') {
    const loader = $('loadingView');
    if (isLoading) {
      $('loadingTitle').textContent = title;
      $('loadingSubtitle').textContent = subtitle;
      document.querySelectorAll('.step-panel').forEach((p) => p.classList.remove('active'));
      loader.classList.add('active');
    } else {
      loader.classList.remove('active');
    }
  }

  function updateStepperUI() {
    const session = getCurrentSession();
    const hasAnalysis = Boolean(session?.analysis);
    const stepOrder = ['setup', 'analysis', 'interview', 'report'];
    const currentIdx = stepOrder.indexOf(state.step);

    document.querySelectorAll('.step-btn').forEach((btn) => {
      const s = btn.dataset.step;
      const idx = stepOrder.indexOf(s);
      btn.classList.toggle('active', s === state.step);
      btn.classList.toggle('completed', hasAnalysis && idx < currentIdx);
      if (s !== 'setup') {
        btn.disabled = !hasAnalysis;
      }
    });
  }

  function goToStep(step) {
    stopVoiceRecording();
    pauseTimer();

    const session = getCurrentSession();
    if (step !== 'setup' && !session?.analysis) {
      toast('Analyze your resume first to unlock this step.', 'error');
      return;
    }

    state.step = step;
    setLoading(false);
    document.querySelectorAll('.step-panel').forEach((p) => p.classList.remove('active'));
    $(`step-${step}`).classList.add('active');
    updateStepperUI();

    if (step === 'analysis') renderAnalysis(session);
    if (step === 'interview') renderInterview(session);
    if (step === 'report') renderReport(session);

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---- Step 1: Setup ----
  function updateInputCounts() {
    $('resumeCharCount').textContent = `${window.PrepEngine.countWords($('resumeInput').value)} words`;
    $('jdCharCount').textContent = `${window.PrepEngine.countWords($('jdInput').value)} words`;
  }

  function showSetupError(msg) {
    const el = $('setupError');
    if (msg) {
      el.textContent = msg;
      el.classList.add('visible');
    } else {
      el.textContent = '';
      el.classList.remove('visible');
    }
  }

  function applyPreset(key) {
    const preset = window.PrepEngine.SAMPLE_PRESETS[key];
    if (!preset) return;
    $('targetRoleInput').value = preset.role;
    $('experienceSelect').value = preset.experience;
    $('focusSelect').value = preset.focus;
    $('resumeInput').value = preset.resume;
    $('jdInput').value = preset.jd;
    $('uploadFileName').textContent = `Loaded sample: ${preset.role}`;
    updateInputCounts();
    showSetupError('');
    toast(`Loaded "${preset.role}" sample — ready to analyze!`, 'success');
  }

  async function handleResumeFile(file) {
    if (!file) return;
    showSetupError('');
    $('uploadFileName').textContent = `Reading ${file.name}…`;
    try {
      const text = await window.PrepEngine.parseResumeFile(file);
      $('resumeInput').value = text;
      $('uploadFileName').textContent = `Uploaded: ${file.name}`;
      updateInputCounts();
      toast(`Extracted ${window.PrepEngine.countWords(text)} words from ${file.name}`, 'success');
    } catch (err) {
      $('uploadFileName').textContent = 'Drop a PDF, DOCX, or TXT resume';
      showSetupError(err?.message || 'Could not read that file.');
      toast('Could not parse file — try pasting text instead.', 'error');
    }
  }

  async function handleAnalyze() {
    if (state.analyzing) return;
    const role = $('targetRoleInput').value.trim();
    const experience = $('experienceSelect').value;
    const focus = $('focusSelect').value;
    const resume = $('resumeInput').value.trim();
    const jd = $('jdInput').value.trim();

    if (!role) {
      showSetupError('Please enter a Target Role Title (e.g., Senior Product Manager).');
      $('targetRoleInput').focus();
      return;
    }
    if (window.PrepEngine.countWords(resume) < 15) {
      showSetupError('Please paste or upload your resume (at least 15 words) so we can tailor real feedback.');
      $('resumeInput').focus();
      return;
    }
    if (role.length > 150 || resume.length > 12000 || jd.length > 9000) {
      showSetupError('Please keep your role under 150 characters, resume under 12,000 characters and job description under 9,000 characters.');
      return;
    }
    showSetupError('');
    state.analyzing = true;
    $('analyzeBtn').disabled = true;
    const badge = getEngineBadgeInfo();
    setLoading(
      true,
      badge.live ? 'AI is analyzing your resume against the role…' : 'Analyzing your resume & mapping gaps…',
      badge.live
        ? 'Checking keyword fit, rewriting weak bullets, and generating 6 custom mock questions.'
        : 'Running instant skill extraction, impact audit, and building your tailored interview deck.'
    );

    let analysis;
    try {
      analysis = await window.PrepEngine.analyze(
      { role, experience, focus, resume, jd },
      state.settings,
      state.serverStatus
      );
    } catch (_) {
      goToStep('setup');
      showSetupError('Analysis could not be completed. Please try again with shorter inputs.');
      return;
    } finally {
      state.analyzing = false;
      $('analyzeBtn').disabled = false;
    }

    const session = {
      id: `sess_${Date.now()}`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      role,
      experience,
      focus,
      resume,
      jd,
      analysis,
      answers: {},       // { qId: "answer text" }
      evaluations: {},   // { qId: evaluationObj }
      checklist: DEFAULT_CHECKLIST.map((text) => ({ text, done: false })),
    };

    state.sessions.unshift(session);
    if (state.sessions.length > 20) state.sessions = state.sessions.slice(0, 20);
    state.currentSessionId = session.id;
    state.activeQuestionIndex = 0;
    saveSessions();

    if (analysis.warning) {
      toast('Live AI unavailable or incomplete — used Instant Local Analysis instead.', 'error');
    } else {
      toast(`Prep plan ready! Match score: ${analysis.matchScore}/100`, 'success');
    }

    goToStep('analysis');
  }

  // ---- Step 2: Analysis Rendering ----
  function barClass(score) {
    if (score >= 78) return 'high';
    if (score >= 58) return 'mid';
    return 'low';
  }

  function renderAnalysis(session) {
    const a = session.analysis;
    const banner = $('analysisModeBanner');
    banner.className = `mode-banner ${a.isLive ? 'live' : 'local'}`;
    if (a.isLive) {
      banner.innerHTML = `<span><strong>${escapeHtml(a.modeLabel)}</strong> · Tailored directly to your resume &amp; target job description.</span>`;
    } else if (state.serverStatus?.configured) {
      banner.innerHTML = `<span><strong>${escapeHtml(a.modeLabel)}</strong> · Live AI was temporarily unavailable, so we ran instant analysis to keep your flow uninterrupted.</span>`;
    } else {
      banner.innerHTML = `<span><strong>${escapeHtml(a.modeLabel)}</strong> · Full workflow active with zero API cost. <button type="button" class="btn btn-secondary btn-sm" id="bannerConfigBtn" style="margin-left:8px;">Connect Free Gemini Key</button></span>`;
    }

    const bannerBtn = $('bannerConfigBtn');
    if (bannerBtn) bannerBtn.addEventListener('click', openSettingsModal);

    // Animated ring
    const ring = $('matchRingCircle');
    const score = a.matchScore;
    ring.style.stroke = score >= 78 ? 'var(--success)' : score >= 58 ? 'var(--primary)' : 'var(--warn)';
    ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - score / 100));
      });
    });

    $('matchScoreNumber').textContent = String(score);
    $('matchVerdictLabel').textContent = a.verdict;
    $('matchVerdictLabel').style.color = score >= 78 ? 'var(--success)' : score >= 58 ? 'var(--primary)' : 'var(--warn)';

    $('analysisRoleHeading').textContent = session.role;
    $('analysisExecutiveSummary').textContent = a.summary;

    $('breakdownBars').innerHTML = a.breakdown
      .map(
        (b) => `
        <div class="metric-row">
          <span class="metric-name">${escapeHtml(b.label)}</span>
          <div class="metric-track"><div class="metric-fill ${barClass(b.score)}" style="width:${b.score}%;"></div></div>
          <span class="metric-val">${b.score}</span>
        </div>`
      )
      .join('');

    $('matchedCountChip').textContent = String(a.matchedKeywords.length);
    $('matchedKeywordsList').innerHTML = a.matchedKeywords.length
      ? a.matchedKeywords.map((k) => `<span class="chip chip-match">✓ ${escapeHtml(k)}</span>`).join('')
      : `<span class="text-sm text-muted">No exact keyword matches yet — paste the full job description for sharper mapping.</span>`;

    $('missingCountChip').textContent = String(a.missingKeywords.length);
    $('missingKeywordsList').innerHTML = a.missingKeywords.length
      ? a.missingKeywords.map((k) => `<span class="chip chip-gap">+ ${escapeHtml(k)}</span>`).join('')
      : `<span class="chip chip-match">Strong keyword coverage!</span>`;

    $('elevatorPitchBox').textContent = a.elevatorPitch;

    $('interviewTrapsList').innerHTML = a.interviewTraps
      .map((t) => `<li><span class="list-dot warn"></span><span>${escapeHtml(t)}</span></li>`)
      .join('');

    $('bulletRewritesList').innerHTML = a.bulletRewrites.length
      ? a.bulletRewrites
          .map(
            (b, i) => `
            <div class="rewrite-item">
              <div class="rewrite-before">
                <div class="flex-row" style="align-items:flex-start;flex-wrap:nowrap;">
                  <span class="rewrite-tag before">Before</span>
                  <span>${escapeHtml(b.before)}</span>
                </div>
              </div>
              <div class="rewrite-after">
                <div class="flex-row" style="align-items:flex-start;flex-wrap:nowrap;">
                  <span class="rewrite-tag after">After</span>
                  <span>${escapeHtml(b.after)}</span>
                </div>
                <button type="button" class="btn btn-secondary btn-sm copy-rewrite-btn" data-idx="${i}">Copy</button>
              </div>
              <div class="rewrite-reason"><strong>Why it works:</strong> ${escapeHtml(b.reason)}</div>
            </div>`
          )
          .join('')
      : `<p class="text-sm text-muted">No bullets detected — try adding bullet points starting with "-" to your resume text.</p>`;

    document.querySelectorAll('.copy-rewrite-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = a.bulletRewrites[Number(btn.dataset.idx)];
        if (item) copyText(item.after, 'Upgraded bullet copied!');
      });
    });
  }

  // ---- Step 3: Mock Interview ----
  function getQuestionList(session) {
    return session?.analysis?.questions || [];
  }

  function updateStarChips(text) {
    const star = window.PrepEngine.detectSTAR(text);
    $('starS').classList.toggle('detected', star.s);
    $('starT').classList.toggle('detected', star.t);
    $('starA').classList.toggle('detected', star.a);
    $('starR').classList.toggle('detected', star.r);
  }

  function formatTime(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function updateTimerDisplay() {
    const pill = $('answerTimer');
    pill.textContent = formatTime(state.timer.seconds);
    pill.classList.toggle('running', state.timer.running && state.timer.seconds <= 120);
    pill.classList.toggle('over', state.timer.seconds > 120);
    $('toggleTimerBtn').textContent = state.timer.running ? 'Pause' : state.timer.seconds > 0 ? 'Resume' : 'Start Timer';
  }

  function pauseTimer() {
    if (state.timer.intervalId) {
      clearInterval(state.timer.intervalId);
      state.timer.intervalId = null;
    }
    state.timer.running = false;
    updateTimerDisplay();
  }

  function resetTimer() {
    pauseTimer();
    state.timer.seconds = 0;
    updateTimerDisplay();
  }

  function toggleTimer() {
    if (state.timer.running) {
      pauseTimer();
    } else {
      state.timer.running = true;
      state.timer.intervalId = setInterval(() => {
        state.timer.seconds += 1;
        updateTimerDisplay();
      }, 1000);
      updateTimerDisplay();
    }
  }

  function stopVoiceRecording() {
    if (state.voice.recognition && state.voice.recording) {
      try { state.voice.recognition.stop(); } catch (_) {}
    }
    state.voice.recording = false;
    state.voice.recognition = null;
    $('voiceBtn').classList.remove('recording');
    $('voiceBtnLabel').textContent = 'Speak Answer';
  }

  function toggleVoiceRecording() {
    if (state.voice.recording) {
      stopVoiceRecording();
      return;
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast('Voice dictation works best in Chrome or Edge. You can type your answer directly.', 'error');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = true;

    const baseText = $('answerInput').value.trim();
    let finalTranscript = '';

    recognition.onresult = (event) => {
      if (state.voice.recognition !== recognition || !state.voice.recording) return;
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += piece + ' ';
        } else {
          interim += piece;
        }
      }
      const combined = [baseText, (finalTranscript + interim).trim()].filter(Boolean).join(' ');
      $('answerInput').value = combined.slice(0,4000);
      syncDraftAnswer();
    };

    recognition.onerror = (event) => {
      if (state.voice.recognition !== recognition) return;
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        toast(`Mic error: ${event.error}. Check microphone permissions.`, 'error');
      }
      stopVoiceRecording();
    };

    recognition.onend = () => {
      if (state.voice.recognition === recognition) stopVoiceRecording();
    };

    state.voice.recognition = recognition;
    state.voice.recording = true;
    $('voiceBtn').classList.add('recording');
    $('voiceBtnLabel').textContent = 'Listening… Stop';
    if (!state.timer.running) toggleTimer();
    try {
      recognition.start();
    } catch (_) {
      stopVoiceRecording();
    }
  }

  function syncDraftAnswer() {
    const session = getCurrentSession();
    if (!session) return;
    const questions = getQuestionList(session);
    const q = questions[state.activeQuestionIndex];
    if (!q) return;
    const val = $('answerInput').value;
    if ((session.answers[q.id] || '').trim() !== val.trim() && session.evaluations[q.id]) {
      delete session.evaluations[q.id];
      renderFeedback(null);
      const completed = questions.filter(item => session.evaluations[item.id]).length;
      $('interviewProgressChip').textContent = `${completed} / ${questions.length}`;
      const nav = document.querySelector(`.q-nav-btn[data-qidx="${state.activeQuestionIndex}"]`);
      nav?.classList.remove('done');
      nav?.querySelector('.q-score-badge')?.remove();
      const index = nav?.querySelector('.q-index');
      if (index) index.textContent = String(state.activeQuestionIndex + 1);
    }
    session.answers[q.id] = val;
    session.updatedAt = Date.now();
    $('answerWordCount').textContent = `${window.PrepEngine.countWords(val)} words`;
    updateStarChips(val);
    saveSessions();
  }

  function renderInterview(session) {
    const questions = getQuestionList(session);
    if (!questions.length) return;
    if (state.activeQuestionIndex >= questions.length) state.activeQuestionIndex = 0;

    const doneCount = questions.filter((q) => session.evaluations[q.id]).length;
    $('interviewProgressChip').textContent = `${doneCount} / ${questions.length}`;

    $('questionNav').innerHTML = questions
      .map((q, idx) => {
        const evalObj = session.evaluations[q.id];
        const cls = [
          'q-nav-btn',
          idx === state.activeQuestionIndex ? 'active' : '',
          evalObj ? 'done' : '',
        ].filter(Boolean).join(' ');
        return `
          <button type="button" class="${cls}" data-qidx="${idx}">
            <span class="q-nav-left">
              <span class="q-index">${evalObj ? '✓' : idx + 1}</span>
              <span class="q-nav-meta">${escapeHtml(q.type)}</span>
            </span>
            ${evalObj ? `<span class="q-score-badge">${evalObj.score}/10</span>` : ''}
          </button>`;
      })
      .join('');

    document.querySelectorAll('.q-nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopVoiceRecording();
        resetTimer();
        state.activeQuestionIndex = Number(btn.dataset.qidx);
        renderInterview(session);
      });
    });

    const q = questions[state.activeQuestionIndex];
    $('qTypeBadge').textContent = q.type;
    $('qDifficultyBadge').textContent = q.difficulty;
    $('qDifficultyBadge').className = `chip ${q.difficulty === 'Stretch' ? 'chip-warn' : ''}`;
    $('activeQuestionText').textContent = q.question;
    $('activeQuestionFocus').textContent = `What it tests: ${q.focus}`;

    const hintBox = $('hintBox');
    hintBox.textContent = `Coach hint: ${q.hint}`;
    hintBox.classList.remove('visible');
    $('toggleHintBtn').textContent = 'Show Coach Hint';

    const savedAns = session.answers[q.id] || '';
    $('answerInput').value = savedAns;
    $('answerWordCount').textContent = `${window.PrepEngine.countWords(savedAns)} words`;
    updateStarChips(savedAns);

    $('prevQuestionBtn').disabled = state.activeQuestionIndex === 0;
    $('nextQuestionBtn').textContent = state.activeQuestionIndex === questions.length - 1 ? 'Finish →' : 'Next →';

    renderFeedback(session.evaluations[q.id] || null);
  }

  function renderFeedback(evalObj) {
    const container = $('feedbackContainer');
    if (!evalObj) {
      container.innerHTML = '';
      return;
    }

    const scoreColor = evalObj.score >= 8 ? 'var(--success)' : evalObj.score >= 6 ? 'var(--primary)' : 'var(--warn)';
    const subItems = [
      { label: 'Relevance', val: evalObj.subscores.relevance },
      { label: 'Answer Structure', val: evalObj.subscores.structure },
      { label: 'Evidence & Metrics', val: evalObj.subscores.evidence },
      { label: 'Clarity', val: evalObj.subscores.clarity },
    ];

    container.innerHTML = `
      <div class="feedback-card">
        <div class="feedback-header">
          <div class="flex-row" style="gap:14px;">
            <div class="feedback-score-big">
              <strong style="color:${scoreColor};">${evalObj.score}</strong>
              <span>/ 10</span>
            </div>
            <div>
              <div class="fw-700">${escapeHtml(evalObj.verdict)}</div>
              <div class="text-xs text-muted">${escapeHtml(evalObj.modeLabel)}</div>
            </div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="copyModelAnswerBtn">Copy Model Answer</button>
        </div>

        <div class="feedback-body stack-md">
          <div class="grid-2" style="gap:10px;">
            ${subItems
              .map(
                (s) => `
                <div class="metric-row" style="grid-template-columns:122px minmax(0,1fr) 36px;">
                  <span class="metric-name text-xs">${s.label}</span>
                  <div class="metric-track"><div class="metric-fill ${barClass(s.val * 10)}" style="width:${s.val * 10}%;"></div></div>
                  <span class="metric-val text-xs">${s.val}</span>
                </div>`
              )
              .join('')}
          </div>

          <div class="grid-2">
            <div>
              <h4 class="text-sm fw-700" style="color:var(--success);margin-bottom:8px;">What Worked Well</h4>
              <ul class="clean-list">
                ${evalObj.strengths.map((s) => `<li><span class="list-dot success"></span><span>${escapeHtml(s)}</span></li>`).join('')}
              </ul>
            </div>
            <div>
              <h4 class="text-sm fw-700" style="color:var(--warn);margin-bottom:8px;">How to Sharpen It</h4>
              <ul class="clean-list">
                ${evalObj.improvements.map((s) => `<li><span class="list-dot warn"></span><span>${escapeHtml(s)}</span></li>`).join('')}
              </ul>
            </div>
          </div>

          ${
            evalObj.modelAnswer
              ? `<div>
                  <h4 class="text-sm fw-700" style="margin-bottom:6px;">Upgraded Model Answer</h4>
                  <div class="model-answer-box">${escapeHtml(evalObj.modelAnswer)}</div>
                </div>`
              : ''
          }

          ${
            evalObj.followUp
              ? `<div class="followup-box">
                  <strong>Likely interviewer follow-up:</strong> ${escapeHtml(evalObj.followUp)}
                </div>`
              : ''
          }
        </div>
      </div>`;

    const copyBtn = $('copyModelAnswerBtn');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => copyText(evalObj.modelAnswer, 'Model answer copied!'));
    }
  }

  async function handleSubmitAnswer() {
    if (state.scoring) return;
    const session = getCurrentSession();
    if (!session) return;
    const q = getQuestionList(session)[state.activeQuestionIndex];
    if (!q) return;

    const answer = $('answerInput').value.trim();
    if (window.PrepEngine.countWords(answer) < 8) {
      toast('Write or speak at least a sentence (8+ words) so the coach can evaluate it.', 'error');
      $('answerInput').focus();
      return;
    }

    stopVoiceRecording();
    pauseTimer();

    const btn = $('submitAnswerBtn');
    state.scoring = true;
    btn.disabled = true;
    btn.textContent = 'Scoring Answer…';

    try {
      const evaluation = await window.PrepEngine.evaluate(
        session,
        q,
        answer,
        state.settings,
        state.serverStatus
      );
      // Do not overwrite a draft that changed during a request, or resurrect a removed session.
      if (!state.sessions.includes(session) || String(session.answers[q.id] || '').trim() !== answer) {
        toast('Your draft changed while scoring. Submit the latest version for feedback.', 'info');
        return;
      }
      session.answers[q.id] = answer;
      session.evaluations[q.id] = evaluation;
      session.updatedAt = Date.now();
      saveSessions();

      if (evaluation.warning) {
        toast('Live AI unavailable or incomplete — used Instant Local Coach instead.', 'error');
      } else {
        toast(`Scored ${evaluation.score}/10 — ${evaluation.verdict}`, 'success');
      }
      if (state.step === 'interview' && getCurrentSession() === session) {
        renderInterview(session);
        if (getQuestionList(session)[state.activeQuestionIndex]?.id === q.id) {
          $('feedbackContainer').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      } else if (state.step === 'report' && getCurrentSession() === session) renderReport(session);
    } catch (_) {
      toast('Unable to score the answer. Please try again.', 'error');
    } finally {
      state.scoring = false;
      btn.disabled = false;
      btn.textContent = 'Get Coaching Feedback';
    }
  }

  // ---- Step 4: Report ----
  function computeReadiness(session) {
    const questions = getQuestionList(session);
    const evals = questions.map((q) => ({ q, eval: session.evaluations[q.id] })).filter((x) => x.eval);
    const avgOutOf10 = evals.length
      ? Number((evals.reduce((sum, x) => sum + x.eval.score, 0) / evals.length).toFixed(1))
      : null;
    const match = session.analysis.matchScore;
    const readiness = avgOutOf10 !== null
      ? Math.round(match * 0.45 + avgOutOf10 * 10 * 0.55)
      : null;
    const complete = questions.length > 0 && evals.length === questions.length;
    const readinessLabel = avgOutOf10 === null ? 'Practice a question to estimate readiness'
      : !complete ? `Provisional · ${evals.length}/${questions.length} scored`
      : readiness >= 75 ? 'Strong practice performance'
      : readiness >= 55 ? 'Keep sharpening key gaps' : 'More practice recommended';

    const sortedBest = [...evals].sort((a, b) => b.eval.score - a.eval.score);
    return {
      readiness,
      readinessLabel,
      match,
      avgOutOf10,
      completed: evals.length,
      total: questions.length,
      bestCategory: sortedBest[0] ? sortedBest[0].q.type : null,
      evals,
    };
  }

  function renderReport(session) {
    const stats = computeReadiness(session);
    $('reportSubtitle').textContent = `${session.role} · ${session.experience} · Updated ${formatDate(session.updatedAt)}`;

    $('kpiReadiness').textContent = stats.readiness === null ? '—' : `${stats.readiness}%`;
    $('kpiReadiness').style.color = stats.readiness === null ? 'var(--text-muted)' : stats.readiness >= 75 && stats.completed === stats.total ? 'var(--success)' : stats.readiness >= 55 ? 'var(--primary)' : 'var(--warn)';
    $('kpiReadinessSub').textContent = stats.readinessLabel;

    $('kpiMatch').textContent = `${stats.match}/100`;
    $('kpiMockAvg').textContent = stats.avgOutOf10 !== null ? `${stats.avgOutOf10}/10` : '—';
    $('kpiCompleted').textContent = `${stats.completed} / ${stats.total}`;
    $('kpiBestCat').textContent = stats.bestCategory ? `Strongest: ${stats.bestCategory}` : 'Practice a question in Step 3';

    // Category breakdown
    const catMap = {};
    getQuestionList(session).forEach((q) => {
      if (!catMap[q.type]) catMap[q.type] = [];
      if (session.evaluations[q.id]) catMap[q.type].push(session.evaluations[q.id].score);
    });
    $('categoryBreakdownList').innerHTML = Object.entries(catMap)
      .map(([cat, scores]) => {
        if (!scores.length) {
          return `
            <div class="metric-row" style="grid-template-columns:138px minmax(0,1fr) 52px;">
              <span class="metric-name">${escapeHtml(cat)}</span>
              <div class="metric-track"><div class="metric-fill" style="width:0%;"></div></div>
              <span class="metric-val text-muted">—</span>
            </div>`;
        }
        const avg = Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1));
        return `
          <div class="metric-row" style="grid-template-columns:138px minmax(0,1fr) 52px;">
            <span class="metric-name">${escapeHtml(cat)}</span>
            <div class="metric-track"><div class="metric-fill ${barClass(avg * 10)}" style="width:${avg * 10}%;"></div></div>
            <span class="metric-val">${avg}/10</span>
          </div>`;
      })
      .join('');

    // Checklist
    if (!Array.isArray(session.checklist) || !session.checklist.length) {
      session.checklist = DEFAULT_CHECKLIST.map((text) => ({ text, done: false }));
    }
    $('actionChecklist').innerHTML = session.checklist
      .map(
        (item, idx) => `
        <label class="checklist-item ${item.done ? 'checked' : ''}">
          <input type="checkbox" data-cidx="${idx}" ${item.done ? 'checked' : ''} />
          <span>${escapeHtml(item.text)}</span>
        </label>`
      )
      .join('');

    document.querySelectorAll('#actionChecklist input[type="checkbox"]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const idx = Number(cb.dataset.cidx);
        session.checklist[idx].done = cb.checked;
        cb.closest('.checklist-item').classList.toggle('checked', cb.checked);
        session.updatedAt = Date.now();
        saveSessions();
      });
    });

    // Q&A Review
    $('reportReviewList').innerHTML = getQuestionList(session)
      .map((q, idx) => {
        const ans = session.answers[q.id] || '';
        const ev = session.evaluations[q.id];
        return `
          <details class="review-item" ${idx === 0 || ev ? 'open' : ''}>
            <summary>
              <span style="min-width:0;">${idx + 1}. ${escapeHtml(q.question)}</span>
              <span class="chip ${ev ? 'chip-match' : ''}" style="flex-shrink:0;">
                ${ev ? `${ev.score}/10` : 'Not practiced'}
              </span>
            </summary>
            <div class="review-item-body stack-sm">
              <div class="text-xs text-muted fw-600">${escapeHtml(q.type)} · ${escapeHtml(q.focus)}</div>
              ${
                ans
                  ? `<div><strong>Your answer:</strong><p class="text-sm" style="color:var(--text-secondary);margin-top:3px;">${escapeHtml(ans)}</p></div>`
                  : `<p class="text-sm text-muted">No draft yet — go back to Mock Interview to practice this question.</p>`
              }
              ${
                ev?.modelAnswer
                  ? `<div class="model-answer-box"><strong>Model answer:</strong> ${escapeHtml(ev.modelAnswer)}</div>`
                  : `<div class="followup-box"><strong>Coach hint:</strong> ${escapeHtml(q.hint)}</div>`
              }
            </div>
          </details>`;
      })
      .join('');
  }

  function buildPlainTextReport(session) {
    const stats = computeReadiness(session);
    const lines = [
      `PrepBridge — Interview Readiness Sheet`,
      `Role: ${session.role} (${session.experience})`,
      `Readiness Estimate: ${stats.readiness === null ? 'Not yet scored' : stats.readiness + '%'} | ${stats.readinessLabel} | Resume Match: ${stats.match}/100 | Mock Avg: ${stats.avgOutOf10 === null ? 'N/A' : stats.avgOutOf10 + '/10'}`,
      '',
      `30-SECOND INTRO PITCH:`,
      session.analysis.elevatorPitch,
      '',
      `MISSING KEYWORDS / GAPS:`,
      session.analysis.missingKeywords.join(', ') || 'None',
      '',
      `MOCK INTERVIEW REVIEW:`,
    ];
    getQuestionList(session).forEach((q, idx) => {
      const ev = session.evaluations[q.id];
      lines.push(`${idx + 1}. [${q.type}] ${q.question} (${ev ? ev.score + '/10' : 'Unanswered'})`);
      if (ev?.modelAnswer) lines.push(`   Model: ${ev.modelAnswer}`);
    });
    return lines.join('\n');
  }

  function downloadSessionJson(session) {
    const blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prepbridge-${session.role.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Downloaded session JSON backup.', 'success');
  }

  // ---- Modals & History Drawer ----
  function openSettingsModal() {
    $('aiProviderSelect').value = state.settings.provider;
    $('apiKeyInput').value = state.settings.apiKey;
    $('settingsTestResult').textContent = '';
    updateEngineStatusUI();
    $('settingsModal').classList.add('open');
  }

  function closeSettingsModal() {
    $('settingsModal').classList.remove('open');
  }

  function renderHistoryList() {
    const container = $('historyList');
    if (!state.sessions.length) {
      container.innerHTML = `<div class="text-sm text-muted" style="padding:20px 0;text-align:center;">No saved prep sessions yet. Analyze a resume to save your first session automatically!</div>`;
      return;
    }

    container.innerHTML = state.sessions
      .map((s) => {
        const stats = computeReadiness(s);
        const isCur = s.id === state.currentSessionId;
        return `
          <div class="session-card ${isCur ? 'current' : ''}">
            <div class="session-card-top">
              <div>
                <div class="session-card-title">${escapeHtml(s.role)}</div>
                <div class="session-card-meta">${escapeHtml(formatDate(s.updatedAt))} · ${stats.completed}/${stats.total} practiced</div>
              </div>
              <span class="chip chip-primary" style="font-size:0.74rem;padding:2px 8px;">${stats.match}/100</span>
            </div>
            <div class="flex-row">
              <button type="button" class="btn btn-secondary btn-sm load-sess-btn" data-id="${escapeHtml(s.id)}">Open</button>
              <button type="button" class="btn btn-danger-ghost btn-sm del-sess-btn" data-id="${escapeHtml(s.id)}">Delete</button>
            </div>
          </div>`;
      })
      .join('');

    container.querySelectorAll('.load-sess-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = state.sessions.find((s) => s.id === btn.dataset.id);
        if (!target) return;
        state.currentSessionId = target.id;
        state.activeQuestionIndex = 0;
        $('targetRoleInput').value = target.role;
        $('experienceSelect').value = target.experience;
        $('focusSelect').value = target.focus;
        $('resumeInput').value = target.resume;
        $('jdInput').value = target.jd || '';
        updateInputCounts();
        saveSessions();
        closeHistoryDrawer();
        goToStep('analysis');
      });
    });

    container.querySelectorAll('.del-sess-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        state.sessions = state.sessions.filter((s) => s.id !== id);
        if (state.currentSessionId === id) {
          state.currentSessionId = state.sessions[0]?.id || null;
        }
        saveSessions();
        renderHistoryList();
        updateStepperUI();
        if (!state.currentSessionId && state.step !== 'setup') goToStep('setup');
      });
    });
  }

  function openHistoryDrawer() {
    renderHistoryList();
    $('historyDrawer').classList.add('open');
  }

  function closeHistoryDrawer() {
    $('historyDrawer').classList.remove('open');
  }

  function validSession(s) {
    const plain = x => x && typeof x === 'object' && !Array.isArray(x);
    const text = (x, max=15000) => typeof x === 'string' && x.length <= max;
    const score = (x, max) => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= max;
    const texts = x => Array.isArray(x) && x.length <= 30 && x.every(v => text(v,5000));
    if (!plain(s) || !text(s.role,150) || !s.role.trim() || !text(s.resume,12000) ||
        !text(s.experience,100) || !text(s.focus,100) || !text(s.jd || '',9000) ||
        !plain(s.analysis) || !plain(s.answers) || !plain(s.evaluations)) return false;
    const a = s.analysis;
    if (!score(a.matchScore,100) || !text(a.modeLabel,100) || !text(a.verdict,500) ||
        !text(a.summary) || !text(a.elevatorPitch) || !texts(a.matchedKeywords) || !texts(a.missingKeywords) ||
        !texts(a.interviewTraps) || !Array.isArray(a.breakdown) || a.breakdown.length !== 4 ||
        !a.breakdown.every(b => plain(b) && text(b.label,100) && score(b.score,100)) ||
        !Array.isArray(a.bulletRewrites) || a.bulletRewrites.length > 4 ||
        !a.bulletRewrites.every(b => plain(b) && ['before','after','reason'].every(k => text(b[k],5000))) ||
        !Array.isArray(a.questions) || a.questions.length !== 6 ||
        !a.questions.every(q => plain(q) && ['id','type','difficulty','question','focus','hint'].every(k => text(q[k],5000)) &&
          /^q[1-6]$/.test(q.id) && q.question.trim()) ||
        new Set(a.questions.map(q=>q.id)).size !== 6) return false;
    return Object.entries(s.answers).every(([id,v]) => /^q[1-6]$/.test(id) && text(v,4000)) &&
      Object.entries(s.evaluations).every(([id,e]) => /^q[1-6]$/.test(id) && plain(e) && score(e.score,10) &&
        plain(e.subscores) && ['structure','relevance','evidence','clarity'].every(k => score(e.subscores[k],10)) &&
        text(e.modeLabel,100) && text(e.verdict,500) && texts(e.strengths) && texts(e.improvements) &&
        text(e.modelAnswer) && text(e.followUp)) &&
      (s.checklist === undefined || (Array.isArray(s.checklist) && s.checklist.length <= 20 &&
        s.checklist.every(c => plain(c) && text(c.text,1000) && typeof c.done === 'boolean')));
  }

  function handleImportJson(file) {
    if (!file) return;
    if (file.size > 1024 * 1024) { toast('Session file is too large (1 MB limit).', 'error'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(String(reader.result || ''));
        if (!validSession(imported)) {
          throw new Error('Invalid PrepBridge session file.');
        }
        imported.id = `sess_${Date.now()}`;
        imported.updatedAt = Date.now();
        state.sessions.unshift(imported);
        state.sessions = state.sessions.slice(0,20);
        state.activeQuestionIndex = 0;
        state.currentSessionId = imported.id;
        saveSessions();
        renderHistoryList();
        closeHistoryDrawer();
        goToStep('analysis');
        toast('Session imported!', 'success');
      } catch (err) {
        toast(err?.message || 'Could not import JSON file.', 'error');
      }
    };
    reader.readAsText(file);
  }

  // ---- Wire Events ----
  function bindEvents() {
    $('brandHomeBtn').addEventListener('click', () => goToStep('setup'));
    $('themeToggleBtn').addEventListener('click', toggleTheme);
    $('engineStatusBtn').addEventListener('click', openSettingsModal);
    $('openSettingsBtn').addEventListener('click', openSettingsModal);
    $('closeSettingsBtn').addEventListener('click', closeSettingsModal);
    $('openHistoryBtn').addEventListener('click', openHistoryDrawer);
    $('closeHistoryBtn').addEventListener('click', closeHistoryDrawer);

    // Close modals on backdrop click or Escape
    $('settingsModal').addEventListener('click', (e) => {
      if (e.target === $('settingsModal')) closeSettingsModal();
    });
    $('historyDrawer').addEventListener('click', (e) => {
      if (e.target === $('historyDrawer')) closeHistoryDrawer();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeSettingsModal();
        closeHistoryDrawer();
      }
    });

    // Stepper buttons
    document.querySelectorAll('.step-btn').forEach((btn) => {
      btn.addEventListener('click', () => goToStep(btn.dataset.step));
    });

    // Presets
    document.querySelectorAll('.preset-chip').forEach((chip) => {
      chip.addEventListener('click', () => applyPreset(chip.dataset.preset));
    });

    // Inputs & Dropzone
    $('resumeInput').addEventListener('input', updateInputCounts);
    $('jdInput').addEventListener('input', updateInputCounts);
    $('browseResumeBtn').addEventListener('click', () => $('resumeFileInput').click());
    $('resumeFileInput').addEventListener('change', (e) => {
      handleResumeFile(e.target.files?.[0]);
      e.target.value = '';
    });

    const dropzone = $('resumeDropzone');
    ['dragenter', 'dragover'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.add('dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
      });
    });
    dropzone.addEventListener('drop', (e) => {
      handleResumeFile(e.dataTransfer?.files?.[0]);
    });

    $('clearSetupBtn').addEventListener('click', () => {
      $('targetRoleInput').value = '';
      $('resumeInput').value = '';
      $('jdInput').value = '';
      $('uploadFileName').textContent = 'Drop a PDF, DOCX, or TXT resume';
      showSetupError('');
      updateInputCounts();
    });

    $('analyzeBtn').addEventListener('click', handleAnalyze);

    // Step 2 buttons
    $('editInputsBtn').addEventListener('click', () => goToStep('setup'));
    $('backToSetupBtn').addEventListener('click', () => goToStep('setup'));
    $('startInterviewBtn').addEventListener('click', () => goToStep('interview'));
    $('startInterviewBottomBtn').addEventListener('click', () => goToStep('interview'));
    $('copyPitchBtn').addEventListener('click', () => {
      const s = getCurrentSession();
      if (s?.analysis?.elevatorPitch) copyText(s.analysis.elevatorPitch, '30-sec intro pitch copied!');
    });

    // Step 3 buttons
    $('answerInput').addEventListener('input', syncDraftAnswer);
    $('toggleTimerBtn').addEventListener('click', toggleTimer);
    $('voiceBtn').addEventListener('click', toggleVoiceRecording);
    $('toggleHintBtn').addEventListener('click', () => {
      const visible = $('hintBox').classList.toggle('visible');
      $('toggleHintBtn').textContent = visible ? 'Hide Coach Hint' : 'Show Coach Hint';
    });
    $('submitAnswerBtn').addEventListener('click', handleSubmitAnswer);
    $('prevQuestionBtn').addEventListener('click', () => {
      if (state.activeQuestionIndex > 0) {
        stopVoiceRecording();
        resetTimer();
        state.activeQuestionIndex -= 1;
        renderInterview(getCurrentSession());
      }
    });
    $('nextQuestionBtn').addEventListener('click', () => {
      const s = getCurrentSession();
      const total = getQuestionList(s).length;
      stopVoiceRecording();
      resetTimer();
      if (state.activeQuestionIndex < total - 1) {
        state.activeQuestionIndex += 1;
        renderInterview(s);
      } else {
        goToStep('report');
      }
    });
    $('finishInterviewBtn').addEventListener('click', () => goToStep('report'));

    // Step 4 buttons
    $('backToInterviewBtn').addEventListener('click', () => goToStep('interview'));
    $('printReportBtn').addEventListener('click', () => window.print());
    $('copyReportBtn').addEventListener('click', () => {
      const s = getCurrentSession();
      if (s) copyText(buildPlainTextReport(s), 'Summary copied!');
    });
    $('exportSessionBtn').addEventListener('click', () => {
      const s = getCurrentSession();
      if (s) downloadSessionJson(s);
    });
    $('newSessionBtn').addEventListener('click', () => {
      state.currentSessionId = null;
      $('targetRoleInput').value = '';
      $('resumeInput').value = '';
      $('jdInput').value = '';
      $('uploadFileName').textContent = 'Drop a PDF, DOCX, or TXT resume';
      updateInputCounts();
      saveSessions();
      goToStep('setup');
    });

    // Settings Modal
    $('testApiKeyBtn').addEventListener('click', async () => {
      const testSettings = {
        provider: $('aiProviderSelect').value,
        apiKey: $('apiKeyInput').value.trim(),
      };
      const out = $('settingsTestResult');
      out.style.color = 'var(--text-muted)';
      out.textContent = 'Testing connection…';
      try {
        const label = await window.PrepEngine.testConnection(testSettings);
        out.style.color = 'var(--success)';
        out.textContent = `✓ Connected! (${label})`;
      } catch (err) {
        out.style.color = 'var(--danger)';
        out.textContent = `✕ ${err?.message || 'Connection failed'}`;
      }
    });

    $('saveSettingsBtn').addEventListener('click', () => {
      state.settings = {
        provider: $('aiProviderSelect').value,
        apiKey: $('apiKeyInput').value.trim(),
      };
      saveSettings();
      closeSettingsModal();
      toast(state.settings.apiKey ? 'API key saved locally in this browser.' : 'Switched to default engine.', 'success');
    });

    $('clearApiKeyBtn').addEventListener('click', () => {
      state.settings.apiKey = '';
      $('apiKeyInput').value = '';
      saveSettings();
      $('settingsTestResult').textContent = 'Browser key removed.';
      toast('Removed browser API key.', 'info');
    });

    // History Drawer actions
    $('importJsonBtn').addEventListener('click', () => $('importJsonInput').click());
    $('importJsonInput').addEventListener('change', (e) => {
      handleImportJson(e.target.files?.[0]);
      e.target.value = '';
    });
    $('clearHistoryBtn').addEventListener('click', () => {
      if (!state.sessions.length || !window.confirm('Clear all locally saved prep sessions? Export any sessions you need first.')) return;
      state.sessions = [];
      state.currentSessionId = null;
      saveSessions();
      renderHistoryList();
      updateStepperUI();
      if (state.step !== 'setup') goToStep('setup');
      toast('All saved sessions cleared.', 'info');
    });
  }

  // ---- Init ----
  async function init() {
    loadState();
    bindEvents();
    updateHistoryCount();
    updateInputCounts();
    updateStepperUI();
    updateEngineStatusUI();

    // Check if deployed with server-side Gemini/OpenAI proxy key
    state.serverStatus = await window.PrepEngine.checkServerStatus();
    updateEngineStatusUI();

    // Restore latest inputs softly if session exists
    const latest = getCurrentSession();
    if (latest) {
      $('targetRoleInput').value = latest.role;
      $('experienceSelect').value = latest.experience;
      $('focusSelect').value = latest.focus;
      $('resumeInput').value = latest.resume;
      $('jdInput').value = latest.jd || '';
      updateInputCounts();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();