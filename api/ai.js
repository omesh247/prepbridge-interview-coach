/**
 * Vercel Serverless Function: /api/ai
 *
 * Keeps your Gemini (or OpenAI) API key secret on the server so judges
 * and users get live AI with zero setup.
 *
 * Environment variables (set in Vercel Project Settings -> Environment Variables):
 *   - GEMINI_API_KEY   (Recommended — free tier from https://aistudio.google.com/apikey)
 *   - GEMINI_MODEL     (Optional — defaults to gemini-2.5-flash)
 *   - OPENAI_API_KEY   (Optional fallback if GEMINI_API_KEY is not set)
 *   - OPENAI_MODEL     (Optional — defaults to gpt-4o-mini)
 */

import { buildAnalyzePrompts, buildEvaluatePrompts } from '../ai-prompts.js';

const ALLOWED_ACTIONS = new Set(['ping', 'analyze', 'evaluate']);
const RATE_WINDOW_MS = 5 * 60 * 1000;
const perClient = new Map();
let rateWindow = Date.now();
let totalRequests = 0;
function withinRateLimit(req) {
  const now = Date.now();
  if (now - rateWindow >= RATE_WINDOW_MS) {
    perClient.clear();
    totalRequests = 0;
    rateWindow = now;
  }
  // Best-effort in-memory guard only; configure distributed/platform rate limiting for production.
  const key = String(req.headers?.['x-vercel-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim().slice(0,128);
  const count = perClient.get(key) || 0;
  if (count >= 20 || totalRequests >= 120) return false;
  perClient.set(key, count + 1);
  totalRequests++;
  return true;
}
function isText(value, max, required=true) {
  return typeof value === 'string' && value.length <= max && (!required || value.trim().length > 0);
}
function getPrompts(action, payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      !isText(payload.role,150) || !isText(payload.experience,100) ||
      !isText(payload.resume, action === 'analyze' ? 12000 : 6000)) return null;
  if (action === 'analyze') {
    if (!isText(payload.focus,100) || !isText(payload.jd,9000,false) ||
        payload.resume.trim().split(/\s+/).length < 15) return null;
    return buildAnalyzePrompts({role:payload.role,experience:payload.experience,focus:payload.focus,resume:payload.resume,jd:payload.jd});
  }
  const q = payload.question;
  if (!q || !isText(q.type,100) || !isText(q.question,4000) || !isText(q.focus,2000) ||
      !isText(payload.answer,4000) || payload.answer.trim().split(/\s+/).length < 8) return null;
  return buildEvaluatePrompts({role:payload.role,experience:payload.experience,resume:payload.resume},
    {type:q.type,question:q.question,focus:q.focus},payload.answer);
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function extractJson(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('Empty model response');
  }
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch (_) {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('Model did not return valid JSON');
  }
}

async function discoverFlashModel(apiKey, signal) {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`, {signal}
    );
    if (!res.ok) return null;
    const json = await res.json();
    const models = Array.isArray(json.models) ? json.models : [];
    const candidates = models
      .filter(
        (m) =>
          m.name &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent') &&
          /gemini/i.test(m.name) &&
          /flash/i.test(m.name) &&
          !/image|audio|tts|embed|live|preview/i.test(m.name)
      )
      .map((m) => m.name.replace(/^models\//, ''))
      .sort()
      .reverse();
    return candidates[0] || null;
  } catch (_) {
    return null;
  }
}

async function callGemini({ apiKey, model, systemPrompt, userPrompt, signal, maxTokens }) {
  const modelsToTry = [
    model,
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash',
  ].filter((m, i, arr) => m && arr.indexOf(m) === i);
  let lastError = null;

  const tryModel = async (currentModel) => {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      currentModel
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: systemPrompt
          ? { parts: [{ text: systemPrompt }] }
          : undefined,
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json',
          maxOutputTokens: maxTokens,
        },
      }),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      const err = new Error(
        `Gemini API (${currentModel}) returned ${response.status}: ${errBody.slice(0, 240)}`
      );
      err.status = response.status;
      throw err;
    }

    const data = await response.json();
    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('') || '';
    return { parsed: extractJson(text), model: currentModel, provider: 'gemini' };
  };

  for (const currentModel of modelsToTry) {
    try {
      return await tryModel(currentModel);
    } catch (err) {
      lastError = err;
      // Fallback to next model on model-not-found, high-demand (503), rate-limit (429), or transient 5xx
      if ([400, 404, 429, 500, 502, 503, 504].includes(err.status)) continue;
      throw err;
    }
  }

  // Dynamic fallback: discover the newest available Flash model for this key
  const discovered = await discoverFlashModel(apiKey, signal);
  if (discovered && !modelsToTry.includes(discovered)) {
    return await tryModel(discovered);
  }

  throw lastError || new Error('Gemini request failed');
}

async function callOpenAI({ apiKey, model, systemPrompt, userPrompt, signal, maxTokens }) {
  const currentModel = model || 'gpt-4o-mini';
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: currentModel,
      temperature: 0.4,
      response_format: { type: 'json_object' },
      max_completion_tokens: maxTokens,
      messages: [
        ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    throw new Error(
      `OpenAI API returned ${response.status}: ${errBody.slice(0, 240)}`
    );
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content || '';
  return { parsed: extractJson(text), model: currentModel, provider: 'openai' };
}

export default async function handler(req, res) {
  const geminiKey = process.env.GEMINI_API_KEY || '';
  const openaiKey = process.env.OPENAI_API_KEY || '';
  const configuredProvider = geminiKey
    ? 'gemini'
    : openaiKey
    ? 'openai'
    : null;

  if (req.method === 'GET') {
    return sendJson(res, 200, {
      configured: Boolean(configuredProvider),
      provider: configuredProvider,
    });
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (_) {
      return sendJson(res, 400, { error: 'Invalid JSON body' });
    }
  }

  const { action, payload } = body || {};

  if (!ALLOWED_ACTIONS.has(action)) {
    return sendJson(res, 400, { error: 'Unsupported action' });
  }

  if (action === 'ping') {
    return sendJson(res, 200, {
      configured: Boolean(configuredProvider),
      provider: configuredProvider,
    });
  }

  if (!configuredProvider) {
    return sendJson(res, 503, {
      error: 'No server AI key configured',
      configured: false,
    });
  }

  if (Object.hasOwn(body, 'systemPrompt') || Object.hasOwn(body, 'userPrompt')) {
    return sendJson(res, 400, { error: 'Unsupported request format' });
  }
  const prompts = getPrompts(action, payload);
  if (!prompts || JSON.stringify(payload).length > 40000) {
    return sendJson(res, 400, { error: 'Invalid input payload' });
  }
  if (!withinRateLimit(req)) {
    res.setHeader('Retry-After', '300');
    return sendJson(res, 429, { error: 'AI request limit reached. Please try again shortly.' });
  }
  const {systemPrompt,userPrompt} = prompts;
  const signal = AbortSignal.timeout(40000);
  const maxTokens = action === 'analyze' ? 8192 : 4096;

  try {
    const result =
      configuredProvider === 'gemini'
        ? await callGemini({
            apiKey: geminiKey,
            model: process.env.GEMINI_MODEL || 'gemini-3.8-flash',
            systemPrompt,
            userPrompt,
            signal,
            maxTokens,
          })
        : await callOpenAI({
            apiKey: openaiKey,
            model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
            systemPrompt,
            userPrompt,
            signal,
            maxTokens,
          });

    return sendJson(res, 200, {
      ok: true,
      provider: result.provider,
      model: result.model,
      data: result.parsed,
    });
  } catch (err) {
    return sendJson(res, 502, {
      ok: false,
      error: 'Live AI is temporarily unavailable. Please retry or use local mode.',
    });
  }
}
