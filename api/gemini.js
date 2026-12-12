// Small helper: pause for `ms` milliseconds (used before retrying Gemini once)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Model names live in env vars so a retired model can be swapped in Vercel without a code change.
// Defaults come from each provider's deprecation page (checked Dec 2026).
const GROQ_MODEL = () => process.env.GROQ_MODEL || "openai/gpt-oss-120b"; // replaces retired llama-3.3-70b-versatile
const GEMINI_MODELS = () =>
  [...new Set([process.env.GEMINI_MODEL, "gemini-3.5-flash-lite", "gemini-2.5-flash-lite"].filter(Boolean))];

// Groq call — OpenAI-compatible chat completions API.
// NOTE: text-only here — it is never given an uploaded PDF/image.
async function callGroq(prompt, systemPrompt, premium = false) {
  const model = GROQ_MODEL();
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model,
      // gpt-oss models spend tokens on hidden reasoning, so give them extra room and keep reasoning short
      max_completion_tokens: premium ? 3000 : 2000,
      temperature: premium ? 0.4 : 0.7,
      ...(model.includes("gpt-oss") ? { reasoning_effort: "low" } : {}),
      messages: [
        {
          role: "system",
          content: premium
            ? `${systemPrompt}\n\nRespond with extra care and polish: be precise, well-structured, and thorough — this is a premium-tier request.`
            : systemPrompt,
        },
        { role: "user", content: prompt },
      ],
    }),
  });

  if (!response.ok) {
    const errBody = await response.text();
    console.error(`Groq error (model ${model}):`, response.status, errBody);
    return null;
  }

  const data = await response.json();
  const text = data.choices?.[0]?.message?.content?.trim() || null;
  if (!text) console.error("Groq returned empty content. finish_reason:", data.choices?.[0]?.finish_reason);
  return text;
}

// One Gemini request against one model. Supports a single { mediaType, data } file, OR a
// `files` array of { label, mediaType, data } for multi-document tools.
async function geminiOnce(model, prompt, systemPrompt, file, files) {
  const parts = [];
  if (files && files.length > 0) {
    for (const f of files) {
      parts.push({ text: `The following document is: ${f.label}` });
      parts.push({ inlineData: { mimeType: f.mediaType, data: f.data } });
    }
  } else if (file) {
    parts.push({ inlineData: { mimeType: file.mediaType, data: file.data } });
  }
  parts.push({ text: `${systemPrompt}\n\n${prompt}` });

  const hasAnyFile = file || (files && files.length > 0);

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { maxOutputTokens: hasAnyFile ? 3000 : 1600 },
      }),
    }
  );

  if (!response.ok) {
    const errBody = await response.text();
    console.error(`Gemini error (model ${model}):`, response.status, errBody);
    return { status: response.status, text: null };
  }

  const data = await response.json();
  const candidate = data.candidates?.[0];
  console.log(`Gemini ${model} finishReason:`, candidate?.finishReason, "| parts:", candidate?.content?.parts?.length);

  // Concatenate ALL text parts — reading only parts[0] can silently drop the rest of the answer.
  const text = (candidate?.content?.parts || [])
    .map(p => p.text || "")
    .join("")
    .trim() || null;

  return { status: 200, text };
}

// Try each configured Gemini model in turn. A 404/400 usually means the model was retired
// or isn't available to this key, so move on to the next one. Returns { text, status }.
async function callGemini(prompt, systemPrompt, file, files) {
  let last = { status: 0, text: null };
  for (const model of GEMINI_MODELS()) {
    last = await geminiOnce(model, prompt, systemPrompt, file, files);
    if (last.text) return last;
    if (last.status === 404 || last.status === 400) continue; // try the next model
    return last; // 429, auth or server errors: another model won't help
  }
  return last;
}

// Gemini with one short retry on rate-limit (429)
async function geminiWithRetry(prompt, systemPrompt, file, files) {
  let result = await callGemini(prompt, systemPrompt, file, files);
  if (result.status === 429) {
    await sleep(1200);
    result = await callGemini(prompt, systemPrompt, file, files);
  }
  return result;
}

// Claude call — supports an optional single { mediaType, data } file, OR a
// `files` array of { label, mediaType, data } for multi-document tools.
async function callClaude(prompt, systemPrompt, file, files) {
  const content = [];
  if (files && files.length > 0) {
    for (const f of files) {
      const isPdf = f.mediaType === "application/pdf";
      content.push({ type: "text", text: `The following document is: ${f.label}` });
      content.push({
        type: isPdf ? "document" : "image",
        source: { type: "base64", media_type: f.mediaType, data: f.data },
      });
    }
  } else if (file) {
    const isPdf = file.mediaType === "application/pdf";
    content.push({
      type: isPdf ? "document" : "image",
      source: { type: "base64", media_type: file.mediaType, data: file.data },
    });
  }
  content.push({ type: "text", text: prompt });

  const hasAnyFile = file || (files && files.length > 0);

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-6",
      max_tokens: hasAnyFile ? 3000 : 1800,
      system: systemPrompt,
      messages: [{ role: "user", content }],
    }),
  });

  if (!response.ok) {
    const errBody = await response.text();
    console.error("Claude error:", response.status, errBody);
    return null;
  }

  const data = await response.json();
  console.log("Claude stop_reason:", data.stop_reason, "| blocks:", data.content?.length);

  // Concatenate ALL text blocks — reading only content[0] can silently
  // drop part of the answer if Claude returns it as multiple blocks.
  const text = (data.content || [])
    .filter(block => block.type === "text")
    .map(block => block.text)
    .join("\n");

  return text || null;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { prompt, systemPrompt, useClaude, file, files } = req.body;
  const hasAnyFile = file || (files && files.length > 0);
  const ok = (text, provider) => res.status(200).json({ text, provider });

  try {
    // Pro & Firm: Claude first (reads files natively), then Gemini, then Groq (text only)
    if (useClaude) {
      if (process.env.ANTHROPIC_API_KEY) {
        const text = await callClaude(prompt, systemPrompt, file, files);
        if (text) return ok(text, "claude");
      } else {
        console.warn("ANTHROPIC_API_KEY not set — premium request uses Gemini/Groq.");
      }

      const g = await geminiWithRetry(prompt, systemPrompt, file, files);
      if (g.text) return ok(g.text, "gemini");

      if (!hasAnyFile) {
        const groqText = await callGroq(prompt, systemPrompt, true);
        if (groqText) return ok(groqText, "groq");
      }
    } else {
      // Free, Starter & Pay-once: Gemini (with retry), then Groq for text-only requests
      const g = await geminiWithRetry(prompt, systemPrompt, file, files);
      if (g.text) return ok(g.text, "gemini");

      if (!hasAnyFile) {
        const groqText = await callGroq(prompt, systemPrompt, false);
        if (groqText) return ok(groqText, "groq");
      }
    }

    console.error("All AI providers failed for this request. File attached:", !!hasAnyFile);
    return res.status(200).json({
      text: hasAnyFile
        ? "Document analysis is temporarily unavailable — please try again in a moment, or paste the key details as text instead."
        : "Sorry, please try again in a moment.",
    });
  } catch (error) {
    console.error("Handler error:", error);
    return res.status(500).json({ text: "Connection error. Please try again." });
  }
}
