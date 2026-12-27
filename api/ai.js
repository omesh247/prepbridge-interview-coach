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

const ALLOWED_ACTIONS = new Set(['ping', 'analyze', 'evaluate', 'rewrite']);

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

async function callGemini({ apiKey, model, systemPrompt, userPrompt }) {
  const modelsToTry = [model, 'gemini-2.5-flash', 'gemini-2.0-flash'].filter(
    (m, i, arr) => m && arr.indexOf(m) === i
  );
  let lastError = null;

  for (const currentModel of modelsToTry) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      currentModel
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: systemPrompt
          ? { parts: [{ text: systemPrompt }] }
          : undefined,
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      lastError = new Error(
        `Gemini API (${currentModel}) returned ${response.status}: ${errBody.slice(0, 240)}`
      );
      // Try next fallback model only on 404/400 model errors
      if (response.status === 404 || response.status === 400) continue;
      throw lastError;
    }

    const data = await response.json();
    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('') || '';
    return { parsed: extractJson(text), model: currentModel, provider: 'gemini' };
  }

  throw lastError || new Error('Gemini request failed');
}

async function callOpenAI({ apiKey, model, systemPrompt, userPrompt }) {
  const currentModel = model || 'gpt-4o-mini';
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: currentModel,
      temperature: 0.4,
      response_format: { type: 'json_object' },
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

  const { action, systemPrompt, userPrompt } = body || {};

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

  if (!userPrompt || typeof userPrompt !== 'string' || userPrompt.length > 35000) {
    return sendJson(res, 400, { error: 'Invalid prompt payload' });
  }

  try {
    const result =
      configuredProvider === 'gemini'
        ? await callGemini({
            apiKey: geminiKey,
            model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
            systemPrompt,
            userPrompt,
          })
        : await callOpenAI({
            apiKey: openaiKey,
            model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
            systemPrompt,
            userPrompt,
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
      error: err?.message || 'AI provider error',
    });
  }
}
