import React, { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import Auth from "./Auth";
import { C } from "./theme";
import { SAMPLE_QUERIES, SAMPLE_BLURBS, EXAMPLE_RESULTS } from "./examples";
import { SAMPLE_FILES } from "./SamplePdfs";

// Page-level reset (runs once): no default browser margin, themed background, so the app fills the screen
if (typeof document !== "undefined" && !document.getElementById("airupee-base-style")) {
  const el = document.createElement("style");
  el.id = "airupee-base-style";
  el.textContent = `html, body, #root { margin: 0; height: 100%; background: ${C.bg}; }`;
  document.head.appendChild(el);
}



// ── PLANS ──────────────────────────────────────────────────────
const PLANS = {
  free: { id: "free", name: "FREE", color: C.muted, model: "Gemini Flash", queriesPerDay: 4 },
  payonce: { id: "payonce", name: "PAY-ONCE", color: C.pink, model: "Gemini Flash", queriesPerDay: "1 task" },
  starter: { id: "starter", name: "STARTER", color: C.blue, model: "Gemini Flash", queriesPerDay: 30 },
  pro: { id: "pro", name: "PRO", color: C.green, model: "Claude Sonnet", queriesPerDay: "Unlimited" },
  firm: { id: "firm", name: "CA FIRM", color: C.purple, model: "Claude Sonnet", queriesPerDay: "Unlimited" },
};

const planCards = [
  { ...PLANS.free, price: "₹0", period: "forever", icon: "🆓", desc: "Try it out", tools: 3, badge: null },
  { ...PLANS.payonce, price: "₹49", period: "/task", icon: "🎫", desc: "No commitment", tools: 10, badge: null },
  { ...PLANS.starter, price: "₹99", period: "/month", icon: "⚡", desc: "Individuals", tools: 5, badge: null },
  { ...PLANS.pro, price: "₹199", period: "/month", icon: "🚀", desc: "Finance professionals", tools: 10, badge: "MOST POPULAR" },
  { ...PLANS.firm, price: "₹2,999", period: "/month", icon: "🏢", desc: "CA firms & teams", tools: 10, badge: "10 USERS" },
];

// ── TOOLS — outcome-based naming ─────────────────────────────────
const TOOLS = [
  {
    id: "chat", icon: "💬", name: "Get Instant Finance Answers", category: "Core",
    desc: "Ask anything — IFRS, GST, tax, investing, journal entries",
    minPlan: "free", modelTier: "light",
  },
  {
    id: "tax", icon: "🧾", name: "Get Tax & GST Guidance", category: "Compliance",
    desc: "India GST, Income Tax, TDS rates with real examples",
    minPlan: "free", modelTier: "light",
  },
  {
    id: "email", icon: "📧", name: "Get Your Finance Email Drafted", category: "Communication",
    desc: "Professional emails — vendor reminders, audit responses, approvals",
    minPlan: "free", modelTier: "light",
  },
  {
    id: "invoice", icon: "📄", name: "Get Your Invoice GL-Coded", category: "Operations",
    desc: "Extract data, suggest GL codes, flag issues automatically",
    minPlan: "free", modelTier: "light",
  },
  {
    id: "gst_reco", icon: "🔄", name: "Get Your GST Reconciled", category: "Compliance",
    desc: "Match Purchase Register vs GSTR-2B, flag ITC risk & vendor issues",
    minPlan: "starter", modelTier: "heavy",
    fileSlots: ["Purchase Register", "GSTR-2B"],
  },
  {
    id: "ratio", icon: "📐", name: "Get Your Financial Ratios Calculated", category: "Reporting",
    desc: "15+ liquidity, profitability, efficiency & leverage ratios with commentary",
    minPlan: "starter", modelTier: "heavy",
  },
  {
    id: "variance", icon: "📊", name: "Get Your Variance Report Written", category: "Reporting",
    desc: "CFO-level budget vs actual commentary, ready to send",
    minPlan: "starter", modelTier: "heavy",
  },
  {
    id: "commentary", icon: "✍️", name: "Get Your Board Report Drafted", category: "Reporting",
    desc: "Board reports, MD&A, investor updates — formal & polished",
    minPlan: "starter", modelTier: "heavy",
  },
  {
    id: "cashflow", icon: "💰", name: "Get Your Cash Flow Forecasted", category: "Planning",
    desc: "3-12 month cash position prediction with liquidity risk flags",
    minPlan: "pro", modelTier: "heavy",
  },
  {
    id: "fraud", icon: "🔍", name: "Get Your Transactions Fraud-Checked", category: "Audit",
    desc: "Spot duplicates, anomalies, suspicious patterns automatically",
    minPlan: "pro", modelTier: "heavy",
  },
  {
    id: "contract", icon: "📑", name: "Get Your Contract Risk-Analyzed", category: "Operations",
    desc: "Extract financial terms, flag risky clauses, plain-English summary",
    minPlan: "pro", modelTier: "heavy",
  },
];

const planRank = { free: 0, payonce: 1, starter: 1, pro: 2, firm: 2 };

// Tools that accept a PDF/image upload in addition to (or instead of) pasted text
const FILE_TOOLS = ["fraud", "invoice", "contract"];
const MAX_FILE_MB = 4;

// Guest mode: visitors can try these tools without logging in, up to a small daily limit
const GUEST_TOOLS = ["chat", "tax"];
const GUEST_DAILY_LIMIT = 2;
const GUEST_STORAGE_KEY = "airupee_guest_usage";

// Never wait forever on the network: reject if a promise takes longer than `ms`
const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);

// localStorage can throw (private mode, blocked storage) — never let that break the app
const readGuestUsage = () => {
  try { return JSON.parse(localStorage.getItem(GUEST_STORAGE_KEY) || "{}"); } catch { return {}; }
};
const writeGuestUsage = (obj) => {
  try { localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(obj)); } catch { /* ignore */ }
};

const hasAccess = (userPlan, toolMinPlan) => planRank[userPlan] >= planRank[toolMinPlan];

// ── MODEL ROUTING ─────────────────────────────────────────────
// Free & Starter (light usage) → Gemini Flash (cheap, fast)
// Pro & Firm (paying for quality) → Claude Sonnet (best reasoning)
// All calls go through our own /api/gemini serverless proxy — never
// call Anthropic or Google directly from the browser (CORS + security).
const callAI = async (prompt, systemPrompt, userPlan, file = null, files = null) => {
  const useClaude = userPlan === "pro" || userPlan === "firm";

  try {
    const response = await fetch("/api/gemini", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, systemPrompt, useClaude, file, files }),
    });
    const data = await response.json();
    return data.text || "Sorry, please try again.";
  } catch {
    return "Connection error. Please try again.";
  }
};

const Spinner = ({ label = "AI is thinking..." }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 10, color: C.muted, fontSize: 14 }}>
    <div style={{ width: 18, height: 18, border: `2px solid ${C.border}`, borderTop: `2px solid ${C.accent}`, borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
    {label}
  </div>
);

const LockedPanel = ({ tool, onUpgrade }) => {
  const requiredPlanCard = planCards.find(p => p.id === tool.minPlan);
  return (
    <div style={{ padding: 40, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", textAlign: "center" }}>
      <div style={{ fontSize: 48, marginBottom: 16, opacity: 0.5 }}>🔒</div>
      <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>{tool.name} is a {requiredPlanCard?.name} feature</div>
      <div style={{ fontSize: 13, color: C.muted, marginBottom: 24, maxWidth: 360 }}>
        Upgrade to {requiredPlanCard?.name} ({requiredPlanCard?.price}{requiredPlanCard?.period}) to unlock this tool, or buy a single ₹49 task pack.
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <button onClick={() => onUpgrade(tool.minPlan)} style={{
          padding: "10px 22px", borderRadius: 10, border: "none",
          background: `linear-gradient(135deg, ${requiredPlanCard?.color}, ${requiredPlanCard?.color}cc)`,
          color: "white", fontWeight: 700, cursor: "pointer", fontSize: 13
        }}>Upgrade to {requiredPlanCard?.name} →</button>
        <button onClick={() => onUpgrade("payonce")} style={{
          padding: "10px 22px", borderRadius: 10, border: `1px solid ${C.pink}`,
          background: "transparent", color: C.pink, fontWeight: 700, cursor: "pointer", fontSize: 13
        }}>Try once — ₹49</button>
      </div>
    </div>
  );
};

const GuestGatePanel = ({ tool, onLogin }) => (
  <div style={{ padding: 40, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", textAlign: "center" }}>
    <div style={{ fontSize: 48, marginBottom: 16 }}>{tool.icon}</div>
    <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>{tool.name}</div>
    <div style={{ fontSize: 13, color: C.muted, marginBottom: 24, maxWidth: 380 }}>
      This tool is available with a free account. Sign up in seconds to unlock it, get 4 queries a day, and keep your history.
    </div>
    <button onClick={onLogin} style={{
      padding: "10px 22px", borderRadius: 10, border: "none",
      background: `linear-gradient(135deg, ${C.accent}, #105139)`,
      color: "white", fontWeight: 700, cursor: "pointer", fontSize: 13
    }}>Log in / Sign up free →</button>
  </div>
);

const UsageBar = ({ userPlan, used, limit, isGuest, onLogin }) => {
  if (limit === "Unlimited" || limit === "1 task") return null;
  const pct = Math.min(100, (used / limit) * 100);
  return (
    <div style={{ padding: "10px 24px", background: C.surface, borderBottom: `1px solid ${C.border}`, display: "flex", alignItems: "center", gap: 12 }}>
      <span style={{ fontSize: 11, color: C.muted, whiteSpace: "nowrap" }}>{used}/{limit} queries today{isGuest ? " (guest)" : ""}</span>
      {isGuest && <span onClick={onLogin} style={{ fontSize: 11, color: C.accentLight, cursor: "pointer", fontWeight: 700, whiteSpace: "nowrap" }}>Sign up free for 4/day →</span>}
      <div style={{ flex: 1, height: 5, background: C.border, borderRadius: 3, maxWidth: 200 }}>
        <div style={{ height: "100%", width: `${pct}%`, background: pct > 80 ? C.red : C.accent, borderRadius: 3, transition: "width 0.3s" }} />
      </div>
      <span style={{ fontSize: 10, color: C.dim, marginLeft: "auto" }}>{PLANS[userPlan]?.model}</span>
    </div>
  );
};

// ── GENERIC TOOL PANEL ────────────────────────────────────────
function ToolPanel({ tool, userPlan, onUse, session, blocked, limitPanel, initial, onSaved }) {
  // When opened from the sidebar history, start with that saved question and answer on screen
  let initVariants = null, initResult = "";
  if (initial) {
    try { const parsed = JSON.parse(initial.output); if (Array.isArray(parsed)) initVariants = parsed; } catch { /* plain text */ }
    if (!initVariants) initResult = initial.output || "";
  }
  const hasFiles = FILE_TOOLS.includes(tool.id) || !!tool.fileSlots;
  const initInput = initial ? (hasFiles ? (initial.input || "").replace(/^\[[^\]]*\]\s*/, "") : (initial.input || "")) : "";

  const [input, setInput] = useState(initInput);
  const [result, setResult] = useState(initResult);
  const [variants, setVariants] = useState(initVariants);
  const [activeVariant, setActiveVariant] = useState(0);
  const [copied, setCopied] = useState(false);
  const [tone, setTone] = useState("Formal");
  const [file, setFile] = useState(null); // { name, mediaType, data, sizeMB }
  const [files, setFiles] = useState({}); // { [slotLabel]: { name, mediaType, data, sizeMB } } — for multi-file tools
  const [fileError, setFileError] = useState("");
  const [loading, setLoading] = useState(false);
  const [isExample, setIsExample] = useState(false); // true while a pre-written sample result is on screen

  const TONES = ["Formal", "Casual", "Friendly", "Urgent", "Firm"];

  const saveToHistory = async (savedInput, savedOutput) => {
    if (!session) return;
    try {
      const { data } = await supabase
        .from("chat_history")
        .insert({ user_id: session.user.id, tool_id: tool.id, input: savedInput, output: savedOutput })
        .select("id, tool_id, input, output, created_at")
        .single();
      if (data && onSaved) onSaved({ ...data, tool_id: data.tool_id || tool.id });
    } catch { /* saving history is best-effort — the answer is already on screen */ }
  };

  const systemPrompts = {
    chat: "You are an expert Finance AI assistant specializing in Indian finance, accounting, IFRS, and corporate finance. Give precise, practical, professional answers. Use ₹ for Indian Rupee. IMPORTANT: If the question involves Indian Income Tax slabs, always use these current FY 2026-27 rates, NOT older figures from your training data — New Regime: ₹0-4L nil, ₹4-8L 5%, ₹8-12L 10%, ₹12-16L 15%, ₹16-20L 20%, ₹20-24L 25%, above ₹24L 30%, standard deduction ₹75,000, rebate u/s 87A up to ₹60,000 (income ≤₹12L). Old Regime: ₹0-2.5L nil, ₹2.5-5L 5%, ₹5-10L 20%, above ₹10L 30%, rebate u/s 87A up to ₹12,500 (income ≤₹5L). Health & Education Cess: 4% on tax. If unsure whether a rate has changed, say so rather than guessing, and suggest verifying with a CA or the Income Tax portal.",
    tax: `You are an expert Indian tax advisor (CA level). Give accurate, practical advice on GST, Income Tax, and TDS.

Always use these CURRENT FY 2026-27 rates — do NOT use older figures from your training data:

**New Tax Regime (default):**
₹0-4L: nil | ₹4-8L: 5% | ₹8-12L: 10% | ₹12-16L: 15% | ₹16-20L: 20% | ₹20-24L: 25% | above ₹24L: 30%
Standard deduction: ₹75,000. Rebate u/s 87A: up to ₹60,000 if taxable income ≤ ₹12L (effectively zero tax up to ₹12L income after standard deduction).

**Old Tax Regime (optional, for those still claiming exemptions):**
₹0-2.5L: nil | ₹2.5-5L: 5% | ₹5-10L: 20% | above ₹10L: 30%
Rebate u/s 87A: up to ₹12,500 if taxable income ≤ ₹5L. Deductions like 80C (₹1.5L cap), 80CCD(1B) NPS (₹50K), HRA exemption, and 80D health insurance are only available under this regime.

**Both regimes:** Health & Education Cess is 4% on the tax amount (after rebate).

When comparing regimes or calculating tax for a given income, show the slab-by-slab breakdown clearly, apply the correct rebate, add cess, and state the final tax amount for each regime plus which one is better and by how much.

If a rate might have changed since your training data or you're unsure, say so explicitly rather than guessing, and recommend the person verify with a practicing CA or the official Income Tax e-filing portal before filing.`,
    email: "You are a senior Finance Manager writing professional business emails. Write clear, concise, effective finance emails with subject line, greeting, body, and sign-off.",
    invoice: `You are an expert Indian accounts-payable accountant. Extract the invoice details, check them, and suggest GL coding for a typical small or mid-sized Indian business.

Check and report on: (1) arithmetic — line totals, taxable value, tax and invoice total; (2) GSTIN format for supplier and buyer; (3) place of supply vs the supplier's state (taken from the GSTIN state code): inter-state supplies need IGST, intra-state supplies need CGST + SGST — flag any mismatch and explain the input-credit impact; (4) whether the tax rate looks consistent with the SAC/HSN code; (5) missing mandatory fields or possible duplicates; (6) whether the expense covers a future period and should be treated as a prepayment; (7) whether TDS may apply.

Format: EXTRACTED DETAILS, ISSUES FOUND (High / Medium / Check, most serious first), PASSED CHECKS, SUGGESTED GL CODING (say the account names are examples to map to the user's chart of accounts). Use plain text, no markdown symbols. Do not state tax rates unless you are sure they are current; say when something should be verified.`,
    gst_reco: `You are an expert Indian GST compliance analyst. You will be given two documents: a company's Purchase Register (their own record of purchase invoices) and their GSTR-2B (the auto-populated statement from the GST portal showing what vendors have actually reported).

Your job is to reconcile the two and produce a clear, structured, audit-ready report with these sections:

1. **Summary** — total invoices in each document, how many matched, how many didn't.
2. **Matched Invoices** — briefly confirm these are clean, no action needed.
3. **Mismatches** — invoices present in both but with differing amounts, tax values, or dates. Explain each discrepancy plainly.
4. **Missing from GSTR-2B** — invoices in the Purchase Register that the vendor hasn't reported yet. Flag these as ITC risk — the business cannot claim input tax credit until the vendor files it. Suggest following up with the vendor.
5. **Missing from Purchase Register** — invoices in GSTR-2B not recorded in the Purchase Register. Flag as a possible missed expense entry or an invoice booked incorrectly.
6. **Vendor Compliance Notes** — flag any vendor with repeated mismatches or missing filings, since this pattern often indicates an unreliable or non-compliant vendor worth reconsidering.
7. **Action Items** — a short, concrete checklist of what the finance team should do next.

Be precise with figures, use ₹ for amounts, and keep the tone professional and audit-ready. If the documents provided are incomplete or unclear, say so plainly rather than guessing at figures.`,
    ratio: "You are a financial analyst. Calculate and explain financial ratios (liquidity, profitability, efficiency, leverage) with plain-English commentary and India context where relevant.",
    variance: "You are a CFO writing board-level variance analysis. Be precise, professional and insightful.",
    commentary: "You are a CFO writing professional financial reports for board members and investors. Use formal, confident, authoritative language.",
    cashflow: "You are a treasury manager and cash flow expert. Create realistic, detailed forecasts with practical recommendations for Indian businesses.",
    fraud: `You are a forensic accountant reviewing a list of payments. Look for: exact or near duplicates; split payments (same vendor, same or nearby dates, amounts that together cross an approval limit); amounts clustered just below a stated approval threshold; the same recurring amount paid more than once in a period; payments to the same vendor under different descriptions; unusual approvers or missing approvals; and round-number patterns.

If the document states an approval policy, use it. Report findings grouped as HIGH RISK, MEDIUM RISK and NO ISSUE NOTED, cite the exact dates, vendors and amounts, say what to verify for each, and finish with SUGGESTED NEXT STEPS. Flag patterns for review — do not accuse anyone of fraud. Use plain text, no markdown symbols.`,
    contract: `You are a contract review specialist with finance expertise. Review the contract for a business reader.

Report: KEY FINANCIAL TERMS (fees, payment terms, term, penalties, caps); then risky or one-sided clauses grouped as HIGH RISK, MEDIUM RISK and LOWER RISK. For each, cite the clause, explain in plain English why it matters (with a rupee example when the numbers allow), and suggest what to negotiate. Note any important protections that are NOT in the document (for example service levels, data protection, termination for cause). Include notice and renewal dates worth diarising. Use plain text, no markdown symbols. End by saying this is a screen, not legal advice.`,
  };

  const placeholders = {
    chat: "Ask any finance question... e.g. What is IFRS 15?",
    tax: "e.g. GST on hotel services, TDS on professional fees...",
    email: "Describe the situation... e.g. Vendor payment is 30 days overdue",
    invoice: "Paste invoice text here...",
    gst_reco: "Add any extra context (optional) — e.g. specific vendors to focus on, or the GST period covered...",
    ratio: "Paste P&L/Balance Sheet figures... e.g. Revenue: 50,00,000, Net Profit: 8,00,000, Current Assets: 20,00,000, Current Liabilities: 12,00,000",
    variance: "Enter budget vs actual... e.g. Revenue Budget 50,00,000 Actual 46,50,000; Marketing Budget 3,00,000 Actual 4,20,000",
    commentary: "Enter company, period, revenue, expenses, profit, key notes...",
    cashflow: "Opening balance, expected inflows, expected outflows...",
    fraud: "Paste transaction data (Date, Description, Amount, Vendor)...",
    contract: "Paste contract text here...",
  };

  const handleFile = (selected) => {
    setFileError("");
    if (!selected) return;
    const sizeMB = selected.size / (1024 * 1024);
    const allowedTypes = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
    if (!allowedTypes.includes(selected.type)) {
      setFileError("Please upload a PDF, PNG, JPG, or WEBP file.");
      return;
    }
    if (sizeMB > MAX_FILE_MB) {
      setFileError(`File is too large — please keep it under ${MAX_FILE_MB}MB.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result.split(",")[1];
      setFile({ name: selected.name, mediaType: selected.type, data: base64, sizeMB: sizeMB.toFixed(1) });
    };
    reader.onerror = () => setFileError("Couldn't read that file — please try again.");
    reader.readAsDataURL(selected);
  };

  const handleMultiFile = (slotLabel, selected) => {
    setFileError("");
    if (!selected) return;
    const sizeMB = selected.size / (1024 * 1024);
    const allowedTypes = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
    if (!allowedTypes.includes(selected.type)) {
      setFileError(`${slotLabel}: please upload a PDF, PNG, JPG, or WEBP file.`);
      return;
    }
    if (sizeMB > MAX_FILE_MB) {
      setFileError(`${slotLabel}: file is too large — please keep it under ${MAX_FILE_MB}MB.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result.split(",")[1];
      setFiles(prev => ({ ...prev, [slotLabel]: { name: selected.name, mediaType: selected.type, data: base64, sizeMB: sizeMB.toFixed(1) } }));
    };
    reader.onerror = () => setFileError(`${slotLabel}: couldn't read that file — please try again.`);
    reader.readAsDataURL(selected);
  };

  const run = async () => {
    const hasMultiFiles = tool.fileSlots && Object.keys(files).length > 0;
    if ((!input.trim() && !file && !hasMultiFiles) || loading || blocked) return;
    setIsExample(false);
    setLoading(true);
    onUse();
    setResult("");
    setVariants(null);
    setCopied(false);

    if (tool.id === "email") {
      const variantInstruction = `${systemPrompts.email}

The user has selected "${tone}" as their preferred tone for this email.

Respond ONLY with valid JSON, no markdown, no code fences, no preamble, in exactly this shape:
{"variants":[{"label":"2-4 word label describing the approach","subject":"Email subject line","body":"Full email body with greeting and sign-off"}]}

The FIRST variant must be written strictly in the "${tone}" tone the user asked for. Provide 1-2 additional variants as alternate strategic approaches (for example: a firmer or softer version, more urgent or more patient) so the user has real options — but all variants should still fit a professional finance context.`;

      const res = await callAI(input, variantInstruction, userPlan);
      try {
        const cleaned = res.replace(/```json|```/g, "").trim();
        const parsed = JSON.parse(cleaned);
        if (parsed.variants && Array.isArray(parsed.variants) && parsed.variants.length > 0) {
          setVariants(parsed.variants);
          setActiveVariant(0);
          saveToHistory(input, JSON.stringify(parsed.variants));
        } else {
          setResult(res);
          saveToHistory(input, res);
        }
      } catch {
        // Model didn't return clean JSON — just show the raw text so the
        // user still gets a usable draft instead of a blank result.
        setResult(res);
        saveToHistory(input, res);
      }
    } else if (tool.fileSlots) {
      const uploadedSlots = Object.entries(files).map(([label, f]) => ({ label, mediaType: f.mediaType, data: f.data }));
      const promptText = input.trim() || `Reconcile the attached documents.`;
      const res = await callAI(promptText, systemPrompts[tool.id], userPlan, null, uploadedSlots);
      setResult(res);
      const fileNames = Object.entries(files).map(([label, f]) => `${label}: ${f.name}`).join(", ");
      saveToHistory(fileNames ? `[${fileNames}] ${input}`.trim() : promptText, res);
    } else {
      const promptText = input.trim() || "Analyze the attached document.";
      const res = await callAI(promptText, systemPrompts[tool.id], userPlan, file);
      setResult(res);
      saveToHistory(file ? `[File: ${file.name}] ${input}`.trim() : promptText, res);
    }
    setLoading(false);
  };

  const copyVariant = async (variant) => {
    const text = variant.subject ? `Subject: ${variant.subject}\n\n${variant.body}` : variant.body;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable — silently ignore, text is still visible to select manually.
    }
  };

  // ----- samples: example questions, sample files, pre-written example results -----
  const sampleQueries = SAMPLE_QUERIES[tool.id] || [];
  const sampleFile = SAMPLE_FILES[tool.id];
  const exampleResult = EXAMPLE_RESULTS[tool.id];
  const toFileState = (f) => ({
    name: f.name, mediaType: "application/pdf", data: f.data,
    sizeMB: (f.data.length * 0.75 / (1024 * 1024)).toFixed(2),
  });
  const loadSampleFiles = () => {
    setFileError(""); setIsExample(false); setResult(""); setVariants(null);
    if (tool.fileSlots) {
      const next = {};
      for (const slot of tool.fileSlots) if (sampleFile?.[slot]) next[slot] = toFileState(sampleFile[slot]);
      setFiles(next);
    } else if (sampleFile) {
      setFile(toFileState(sampleFile));
    }
  };
  const showExampleResult = () => {
    if (!exampleResult) return;
    setFileError("");
    if (exampleResult.variants) { setVariants(exampleResult.variants); setActiveVariant(0); setResult(""); }
    else { setVariants(null); setResult(exampleResult); }
    setIsExample(true);
  };


  // Out of queries: show the limit screen, but never hide an answer the user just received
  if (blocked && !loading && !result && !variants) return limitPanel;

  return (
    <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14, height: "100%", overflowY: "auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 11, color: C.muted }}>Powered by <strong style={{ color: C.accentLight }}>{PLANS[userPlan]?.model}</strong></span>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span style={{ fontSize: 10, background: `${C.purple}22`, color: C.purple, padding: "3px 10px", borderRadius: 10 }}>{tool.category}</span>
        </div>
      </div>

      {sampleQueries.length > 0 && (
        <div>
          <div style={{ fontSize: 11, color: C.greenLight, fontWeight: 700, marginBottom: 8 }}>
            ✨ Try an example <span style={{ color: C.dim, fontWeight: 500 }}>· click to fill the box, then run it (uses 1 query)</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {sampleQueries.map((q, i) => (
              <button key={i} onClick={() => setInput(q)} style={{
                textAlign: "left", padding: "8px 12px", borderRadius: 8, cursor: "pointer",
                border: `1px solid ${C.border}`, background: `${C.accent}0d`, color: C.text,
                fontSize: 12, lineHeight: 1.4,
              }}>{q.length > 140 ? q.slice(0, 140) + "…" : q}</button>
            ))}
          </div>
        </div>
      )}

      {(sampleFile || exampleResult) && (
        <div style={{ background: `${C.green}0d`, border: `1px solid ${C.green}40`, borderRadius: 10, padding: "12px 14px" }}>
          <div style={{ fontSize: 12, color: C.greenLight, fontWeight: 700, marginBottom: 4 }}>✨ New here? Try it with sample data</div>
          <div style={{ fontSize: 11.5, color: C.muted, lineHeight: 1.5, marginBottom: 10 }}>{SAMPLE_BLURBS[tool.id]}</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {sampleFile && (
              <button onClick={loadSampleFiles} style={{ padding: "7px 14px", borderRadius: 8, border: `1px solid ${C.green}`, background: "transparent", color: C.greenLight, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                📎 Load sample {tool.fileSlots ? "files" : "file"}
              </button>
            )}
            {exampleResult && (
              <button onClick={showExampleResult} style={{ padding: "7px 14px", borderRadius: 8, border: `1px solid ${C.border}`, background: "transparent", color: C.accentLight, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                👁 See an example result <span style={{ color: C.dim, fontWeight: 500 }}>(free)</span>
              </button>
            )}
          </div>
          {sampleFile && <div style={{ fontSize: 10.5, color: C.dim, marginTop: 8 }}>Loading a sample fills the upload box. Press the main button to analyse it (uses 1 query).</div>}
        </div>
      )}

      {tool.id === "email" && (
        <div>
          <div style={{ fontSize: 11, color: C.muted, marginBottom: 8 }}>Choose a tone</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {TONES.map(t => (
              <button key={t} onClick={() => setTone(t)} style={{
                padding: "7px 16px", borderRadius: 20, cursor: "pointer", fontSize: 12, fontWeight: 700,
                border: `1.5px solid ${tone === t ? C.accent : C.border}`,
                background: tone === t ? `${C.accent}22` : "transparent",
                color: tone === t ? C.accentLight : C.muted,
              }}>{t}</button>
            ))}
          </div>
        </div>
      )}
      {FILE_TOOLS.includes(tool.id) && (
        <div>
          <div style={{ fontSize: 11, color: C.muted, marginBottom: 8 }}>Upload a PDF or image (optional — you can also paste text below)</div>
          <label style={{
            display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", borderRadius: 10,
            border: `1.5px dashed ${file ? C.green : C.border}`, background: C.card, cursor: "pointer",
          }}>
            <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp"
              onChange={e => handleFile(e.target.files?.[0])}
              style={{ display: "none" }} />
            <span style={{ fontSize: 18 }}>📎</span>
            <span style={{ fontSize: 12, color: file ? C.greenLight : C.muted, flex: 1 }}>
              {file ? `${file.name} (${file.sizeMB}MB)` : "Click to choose a file — PDF, PNG, JPG, or WEBP, up to " + MAX_FILE_MB + "MB"}
            </span>
            {file && (
              <span onClick={(e) => { e.preventDefault(); setFile(null); }} style={{ fontSize: 12, color: C.red, cursor: "pointer", fontWeight: 700 }}>Remove</span>
            )}
          </label>
          {fileError && <div style={{ fontSize: 11, color: C.red, marginTop: 6 }}>{fileError}</div>}
        </div>
      )}
      {tool.fileSlots && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 11, color: C.muted }}>Upload both documents for reconciliation — PDF, PNG, JPG, or WEBP, up to {MAX_FILE_MB}MB each</div>
          {tool.fileSlots.map(slot => {
            const f = files[slot];
            return (
              <div key={slot}>
                <div style={{ fontSize: 11, color: C.text, fontWeight: 700, marginBottom: 6 }}>{slot}</div>
                <label style={{
                  display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", borderRadius: 10,
                  border: `1.5px dashed ${f ? C.green : C.border}`, background: C.card, cursor: "pointer",
                }}>
                  <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp"
                    onChange={e => handleMultiFile(slot, e.target.files?.[0])}
                    style={{ display: "none" }} />
                  <span style={{ fontSize: 18 }}>📎</span>
                  <span style={{ fontSize: 12, color: f ? C.greenLight : C.muted, flex: 1 }}>
                    {f ? `${f.name} (${f.sizeMB}MB)` : `Click to choose the ${slot} file`}
                  </span>
                  {f && (
                    <span onClick={(e) => { e.preventDefault(); setFiles(prev => { const n = { ...prev }; delete n[slot]; return n; }); }} style={{ fontSize: 12, color: C.red, cursor: "pointer", fontWeight: 700 }}>Remove</span>
                  )}
                </label>
              </div>
            );
          })}
          {fileError && <div style={{ fontSize: 11, color: C.red }}>{fileError}</div>}
        </div>
      )}
      <textarea value={input} onChange={e => setInput(e.target.value)} rows={6}
        placeholder={placeholders[tool.id]}
        style={{ width: "100%", padding: 14, borderRadius: 10, border: `1px solid ${C.border}`, background: C.card, color: C.text, fontSize: 13, resize: "vertical", outline: "none", boxSizing: "border-box", flexShrink: 0, minHeight: 110, fontFamily: tool.id === "invoice" || tool.id === "fraud" || tool.id === "contract" ? "monospace" : "inherit" }} />
      <button onClick={run} disabled={loading || blocked || (!input.trim() && !file && !(tool.fileSlots && Object.keys(files).length > 0))} style={{
        padding: "12px 24px", borderRadius: 10, border: "none",
        background: loading ? C.dim : `linear-gradient(135deg, ${C.accent}, #105139)`,
        color: "white", fontWeight: 700, cursor: loading ? "not-allowed" : "pointer", fontSize: 14
      }}>{loading ? "Working..." : `${tool.icon} ${tool.name}`}</button>
      {loading && <Spinner label={tool.id === "email" ? "Drafting a few approaches..." : "AI is thinking..."} />}

      {isExample && (result || variants) && (
        <div style={{ fontSize: 11.5, color: C.amber, background: `${C.amber}14`, border: `1px solid ${C.amber}40`, borderRadius: 8, padding: "8px 12px" }}>
          📋 Sample result — pre-written from the fictional sample data, no query used.{sampleFile ? " Load the sample file and run it to see a live result." : " Describe your own situation and run it to get a live draft."}
        </div>
      )}
      {variants && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {variants.map((v, i) => (
              <button key={i} onClick={() => { setActiveVariant(i); setCopied(false); }} style={{
                padding: "8px 16px", borderRadius: 20, cursor: "pointer", fontSize: 12, fontWeight: 700,
                border: `1.5px solid ${i === activeVariant ? C.accent : C.border}`,
                background: i === activeVariant ? `${C.accent}22` : "transparent",
                color: i === activeVariant ? C.accentLight : C.muted,
              }}>{v.label}</button>
            ))}
          </div>
          <div style={{ background: C.card, border: `1px solid ${C.border}`, borderLeft: `4px solid ${C.accent}`, borderRadius: 12, padding: 18 }}>
            {variants[activeVariant].subject && (
              <div style={{ fontSize: 12, color: C.muted, marginBottom: 10, paddingBottom: 10, borderBottom: `1px solid ${C.border}` }}>
                <strong style={{ color: C.text }}>Subject:</strong> {variants[activeVariant].subject}
              </div>
            )}
            <pre style={{ color: C.text, fontSize: 13, whiteSpace: "pre-wrap", lineHeight: 1.7, margin: 0, fontFamily: "inherit" }}>{variants[activeVariant].body}</pre>
            <button onClick={() => copyVariant(variants[activeVariant])} style={{
              marginTop: 14, padding: "8px 18px", borderRadius: 8, border: "none", cursor: "pointer",
              background: copied ? C.green : `linear-gradient(135deg, ${C.accent}, #105139)`,
              color: "white", fontWeight: 700, fontSize: 12,
            }}>{copied ? "✓ Copied" : "Copy this draft"}</button>
          </div>
        </div>
      )}

      {!variants && result && (
        <div style={{ background: C.card, border: `1px solid ${C.border}`, borderLeft: `4px solid ${C.accent}`, borderRadius: 12, padding: 18 }}>
          <pre style={{ color: C.text, fontSize: 13, whiteSpace: "pre-wrap", lineHeight: 1.7, margin: 0, fontFamily: "inherit" }}>{result}</pre>
        </div>
      )}
    </div>
  );
}

// ── PRICING / UPGRADE VIEW ────────────────────────────────────
// ---------- My History: every saved search, across all tools ----------
function HistoryEntryBody({ row }) {
  let variants = null;
  try { const parsed = JSON.parse(row.output); if (Array.isArray(parsed)) variants = parsed; } catch { /* plain text answer */ }
  const pre = { color: C.text, fontSize: 13, whiteSpace: "pre-wrap", lineHeight: 1.7, margin: 0, fontFamily: "inherit" };
  if (variants) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {variants.map((v, i) => (
          <div key={i} style={{ borderTop: i ? `1px solid ${C.border}` : "none", paddingTop: i ? 12 : 0 }}>
            <div style={{ fontSize: 11, color: C.accentLight, fontWeight: 700, marginBottom: 4 }}>{v.label}</div>
            {v.subject && <div style={{ fontSize: 12, color: C.muted, marginBottom: 6 }}><strong style={{ color: C.text }}>Subject:</strong> {v.subject}</div>}
            <pre style={pre}>{v.body}</pre>
          </div>
        ))}
      </div>
    );
  }
  return <pre style={pre}>{row.output}</pre>;
}

function HistoryView({ session, onOpenEntry, onDeleted }) {
  const [rows, setRows] = useState(null); // null = still loading
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState("");
  const [toolFilter, setToolFilter] = useState("all");
  const [openId, setOpenId] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [deleteError, setDeleteError] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { data, error } = await withTimeout(
          supabase.from("chat_history")
            .select("id, tool_id, input, output, created_at")
            .eq("user_id", session.user.id)
            .order("created_at", { ascending: false })
            .limit(200), 8000);
        if (error) throw error;
        setRows(data || []);
      } catch {
        setLoadError(true);
        setRows([]);
      }
    })();
  }, [session]);

  const toolMeta = (id) => TOOLS.find(t => t.id === id) || { icon: "💬", name: String(id || "Saved search") };

  const remove = async (id) => {
    setDeleteError(false);
    try {
      const { error } = await supabase.from("chat_history").delete().eq("id", id);
      if (error) throw error;
      setRows(r => r.filter(x => x.id !== id));
      if (onDeleted) onDeleted(id);
      setConfirmId(null);
      if (openId === id) setOpenId(null);
    } catch { setDeleteError(true); }
  };

  const copyAnswer = async (row) => {
    let text = row.output || "";
    try {
      const parsed = JSON.parse(row.output);
      if (Array.isArray(parsed)) text = parsed.map(v => `${v.label}\n${v.subject ? `Subject: ${v.subject}\n` : ""}${v.body}`).join("\n\n---\n\n");
    } catch { /* plain text */ }
    try { await navigator.clipboard.writeText(text); setCopiedId(row.id); setTimeout(() => setCopiedId(null), 1500); } catch { /* clipboard blocked */ }
  };

  if (rows === null) {
    return <div style={{ padding: 40, display: "flex", justifyContent: "center" }}><Spinner label="Loading your history..." /></div>;
  }

  const toolsPresent = [...new Set(rows.map(r => r.tool_id))];
  const q = query.trim().toLowerCase();
  const shown = rows.filter(r =>
    (toolFilter === "all" || r.tool_id === toolFilter) &&
    (!q || (r.input || "").toLowerCase().includes(q) || (r.output || "").toLowerCase().includes(q)));

  const control = { padding: "9px 12px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.card, color: C.text, fontSize: 12, outline: "none" };
  const smallBtn = (color) => ({ padding: "6px 12px", borderRadius: 7, border: `1px solid ${color}`, background: "transparent", color, fontSize: 11, fontWeight: 700, cursor: "pointer" });

  return (
    <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14, height: "100%", overflowY: "auto" }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search your questions and answers..."
          style={{ ...control, flex: 1, minWidth: 200 }} />
        <select value={toolFilter} onChange={e => setToolFilter(e.target.value)} style={control}>
          <option value="all">All tools</option>
          {toolsPresent.map(id => <option key={id} value={id}>{toolMeta(id).name}</option>)}
        </select>
        <span style={{ fontSize: 11, color: C.muted }}>{shown.length} of {rows.length} saved</span>
      </div>

      {loadError && <div style={{ fontSize: 12, color: C.amber }}>We couldn't load your history right now. Please try again shortly.</div>}
      {deleteError && <div style={{ fontSize: 12, color: C.red }}>Couldn't delete that entry — please try again.</div>}

      {!loadError && rows.length === 0 && (
        <div style={{ textAlign: "center", color: C.muted, fontSize: 13, padding: 40 }}>
          Nothing saved yet. Ask a question in any tool and it will show up here.
        </div>
      )}
      {rows.length > 0 && shown.length === 0 && (
        <div style={{ textAlign: "center", color: C.muted, fontSize: 13, padding: 30 }}>No saved searches match that.</div>
      )}

      {shown.map(r => {
        const meta = toolMeta(r.tool_id);
        const open = openId === r.id;
        return (
          <div key={r.id} style={{ background: C.card, border: `1px solid ${open ? C.accent : C.border}`, borderRadius: 10 }}>
            <div onClick={() => setOpenId(open ? null : r.id)} style={{ padding: "10px 14px", cursor: "pointer", display: "flex", gap: 10, alignItems: "center" }}>
              <span style={{ fontSize: 18 }}>{meta.icon}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12.5, color: C.text, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{historyTitle(r)}</div>
                <div style={{ fontSize: 10.5, color: C.dim, marginTop: 2 }}>{meta.name} · {new Date(r.created_at).toLocaleString()}</div>
              </div>
              <span style={{ fontSize: 11, color: C.muted }}>{open ? "▲" : "▼"}</span>
            </div>
            {open && (
              <div style={{ padding: "4px 14px 14px", borderTop: `1px solid ${C.border}` }}>
                <div style={{ fontSize: 11, color: C.muted, margin: "10px 0 4px" }}>Your question</div>
                <pre style={{ color: C.text, fontSize: 12.5, whiteSpace: "pre-wrap", margin: "0 0 12px", fontFamily: "inherit" }}>{r.input || "(no input)"}</pre>
                <div style={{ fontSize: 11, color: C.muted, marginBottom: 6 }}>Answer</div>
                <HistoryEntryBody row={r} />
                <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
                  <button onClick={() => copyAnswer(r)} style={smallBtn(C.green)}>{copiedId === r.id ? "✓ Copied" : "Copy answer"}</button>
                  <button onClick={() => onOpenEntry(r)} style={smallBtn(C.accentLight)}>Open in {meta.name.replace(/^Get (Your )?/, "")}</button>
                  {confirmId === r.id
                    ? <>
                        <button onClick={() => remove(r.id)} style={smallBtn(C.red)}>Yes, delete</button>
                        <button onClick={() => setConfirmId(null)} style={smallBtn(C.muted)}>Cancel</button>
                      </>
                    : <button onClick={() => setConfirmId(r.id)} style={smallBtn(C.red)}>Delete</button>}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function PricingView({ userPlan, onSelectPlan }) {
  return (
    <div style={{ padding: 24, overflowY: "auto", height: "100%" }}>
      <div style={{ textAlign: "center", marginBottom: 28 }}>
        <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 6 }}>Choose Your Plan</div>
        <div style={{ fontSize: 13, color: C.muted }}>Free & Starter run on Gemini Flash · Pro & Firm run on Claude Sonnet for deeper reasoning</div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14 }}>
        {planCards.map(plan => (
          <div key={plan.id} onClick={() => onSelectPlan(plan.id)} style={{
            background: userPlan === plan.id ? C.cardHover : C.card,
            border: `2px solid ${userPlan === plan.id ? plan.color : C.border}`,
            borderRadius: 14, padding: 18, cursor: "pointer", position: "relative", transition: "all 0.2s"
          }}>
            {plan.badge && <div style={{ position: "absolute", top: -9, left: "50%", transform: "translateX(-50%)", background: plan.color, color: "white", fontSize: 8, fontWeight: 800, padding: "3px 10px", borderRadius: 10, whiteSpace: "nowrap" }}>{plan.badge}</div>}
            <div style={{ fontSize: 24, marginBottom: 6 }}>{plan.icon}</div>
            <div style={{ fontSize: 10, fontWeight: 800, color: plan.color, letterSpacing: 1 }}>{plan.name}</div>
            <div style={{ fontSize: 11, color: C.muted, marginBottom: 10 }}>{plan.desc}</div>
            <div style={{ marginBottom: 10 }}>
              <span style={{ fontSize: 24, fontWeight: 900, color: plan.color }}>{plan.price}</span>
              <span style={{ fontSize: 11, color: C.muted }}>{plan.period}</span>
            </div>
            <div style={{ fontSize: 10, color: C.muted, marginBottom: 3 }}>🛠️ {plan.id === "payonce" ? TOOLS.length : TOOLS.filter(t => planRank[plan.id] >= planRank[t.minPlan]).length}/{TOOLS.length} tools</div>
            <div style={{ fontSize: 10, color: C.muted, marginBottom: 3 }}>⚡ {plan.queriesPerDay} {typeof plan.queriesPerDay === "number" ? "queries/day" : ""}</div>
            <div style={{ fontSize: 10, color: C.dim }}>🤖 {plan.model}</div>
            {userPlan === plan.id && <div style={{ marginTop: 10, fontSize: 11, color: plan.color, fontWeight: 700 }}>✓ Current Plan</div>}
          </div>
        ))}
      </div>

      {/* Tool access grid */}
      <div style={{ marginTop: 32 }}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 14 }}>What Each Plan Unlocks</div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 600 }}>
            <thead>
              <tr style={{ background: C.surface }}>
                <th style={{ padding: "10px 12px", textAlign: "left", fontSize: 11, color: C.muted }}>Tool</th>
                {planCards.filter(p => p.id !== "payonce").map(p => (
                  <th key={p.id} style={{ padding: "10px 12px", textAlign: "center", fontSize: 11, color: p.color }}>{p.icon} {p.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {TOOLS.map((tool, i) => (
                <tr key={tool.id} style={{ borderBottom: `1px solid ${C.border}`, background: i % 2 === 0 ? "transparent" : `${C.surface}40` }}>
                  <td style={{ padding: "10px 12px", fontSize: 12, color: C.text }}>{tool.icon} {tool.name}</td>
                  {["free", "starter", "pro", "firm"].map(pid => (
                    <td key={pid} style={{ padding: "10px 12px", textAlign: "center", fontSize: 14 }}>
                      {hasAccess(pid, tool.minPlan) ? <span style={{ color: C.green }}>✅</span> : <span style={{ color: C.dim }}>❌</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── MAIN APP ──────────────────────────────────────────────────
// ---------- Sidebar history (sits under the tool menu) ----------
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const dayGroup = (iso) => {
  const diff = Math.round((startOfDay(new Date()) - startOfDay(new Date(iso))) / 86400000);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff <= 7) return "Previous 7 days";
  return "Older";
};
const timeAgo = (iso) => {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
};
const toolMetaFor = (id) => TOOLS.find(t => t.id === id) || { icon: "💬", name: String(id || "Saved search") };
const shortToolName = (name) => String(name || "").replace(/^Get (Your )?/, "");
// File tools save their input as "[File: name] question" — show something readable
const historyTitle = (row) => {
  const m = String(row.input || "").match(/^\[(.*?)\]\s*(.*)$/s);
  if (!m) return row.input || "(no input)";
  return m[2].trim() || `📎 ${m[1].replace(/^File:\s*/, "")}`;
};

function RecentSidebar({ session, recent, loaded, activeId, onOpen, onViewAll, onLogin }) {
  const [q, setQ] = useState("");
  const wrap = { flex: "1 1 0", minHeight: 170, display: "flex", flexDirection: "column", borderTop: `1px solid ${C.border}` };
  const label = { fontSize: 9, fontWeight: 800, color: C.dim, letterSpacing: 1 };

  if (!session) {
    return (
      <div style={{ flex: "0 0 auto", borderTop: `1px solid ${C.border}`, padding: "12px 12px" }}>
        <div style={label}>RECENT</div>
        <div style={{ fontSize: 11.5, color: C.muted, lineHeight: 1.5, marginTop: 6 }}>
          <span onClick={onLogin} style={{ color: C.accentLight, fontWeight: 700, cursor: "pointer" }}>Log in</span> to save your searches and find them here later.
        </div>
      </div>
    );
  }

  const needle = q.trim().toLowerCase();
  const shown = recent.filter(r => !needle || historyTitle(r).toLowerCase().includes(needle) || (r.output || "").toLowerCase().includes(needle));
  const groups = ["Today", "Yesterday", "Previous 7 days", "Older"]
    .map(g => ({ g, rows: shown.filter(r => dayGroup(r.created_at) === g) }))
    .filter(x => x.rows.length);

  return (
    <div style={wrap}>
      <div style={{ padding: "10px 12px 6px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={label}>RECENT</span>
        <span onClick={onViewAll} style={{ fontSize: 10.5, color: C.accentLight, cursor: "pointer", fontWeight: 700 }}>View all →</span>
      </div>
      <div style={{ padding: "0 10px 8px" }}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search your history…" aria-label="Search your history"
          style={{ width: "100%", boxSizing: "border-box", padding: "7px 10px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.card, color: C.text, fontSize: 11.5, outline: "none" }} />
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "0 8px 8px" }}>
        {!loaded && <div style={{ fontSize: 11.5, color: C.dim, padding: "8px 6px" }}>Loading…</div>}
        {loaded && recent.length === 0 && (
          <div style={{ fontSize: 11.5, color: C.dim, padding: "8px 6px", lineHeight: 1.5 }}>Nothing yet. Ask a question in any tool and it will show up here.</div>
        )}
        {loaded && recent.length > 0 && shown.length === 0 && <div style={{ fontSize: 11.5, color: C.dim, padding: "8px 6px" }}>No matches.</div>}
        {groups.map(({ g, rows }) => (
          <div key={g} style={{ marginBottom: 6 }}>
            <div style={{ ...label, padding: "6px 6px 4px" }}>{g.toUpperCase()}</div>
            {rows.map(r => {
              const meta = toolMetaFor(r.tool_id);
              const on = activeId === r.id;
              return (
                <button key={r.id} onClick={() => onOpen(r)} title={historyTitle(r)} style={{
                  display: "flex", alignItems: "flex-start", gap: 8, width: "100%", textAlign: "left", cursor: "pointer",
                  padding: "7px 8px", borderRadius: 8, border: "none",
                  background: on ? C.tint : "transparent", borderLeft: on ? `3px solid ${C.accent}` : "3px solid transparent",
                }}>
                  <span style={{ fontSize: 13, lineHeight: "18px" }}>{meta.icon}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 12, fontWeight: on ? 700 : 500, color: on ? C.accentLight : C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{historyTitle(r)}</span>
                    <span style={{ display: "block", fontSize: 10, color: C.dim, marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{shortToolName(meta.name)} · {timeAgo(r.created_at)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.error("AIRupee render error:", error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.bg, color: C.text, fontFamily: "'Inter','DM Sans',system-ui,sans-serif", padding: 24, textAlign: "center" }}>
        <div style={{ maxWidth: 380 }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>⚠️</div>
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Something went wrong</div>
          <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.6, marginBottom: 18 }}>
            The page hit an unexpected error. Your saved history is safe. Reload to continue.
          </div>
          <button onClick={() => window.location.reload()} style={{ padding: "10px 22px", borderRadius: 10, border: "none", background: C.accent, color: "white", fontWeight: 700, cursor: "pointer", fontSize: 13 }}>Reload the page</button>
        </div>
      </div>
    );
  }
}

function FinanceAIApp() {
  const [active, setActive] = useState("chat");
  const [userPlan, setUserPlan] = useState("free");
  const [usage, setUsage] = useState({});
  const [session, setSession] = useState(undefined); // undefined = checking, null = logged out
  const [profileReady, setProfileReady] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [recent, setRecent] = useState([]);          // newest first, last 50 searches
  const [recentLoaded, setRecentLoaded] = useState(false);
  const [entry, setEntry] = useState(null);            // a saved search opened from the sidebar
  const [accountError, setAccountError] = useState(false); // true when Supabase couldn't be reached
  const isGuest = session === null;

  const todayKey = new Date().toDateString();
  const todayISO = new Date().toISOString().slice(0, 10);

  // Watch auth state
  useEffect(() => {
    withTimeout(supabase.auth.getSession(), 6000)
      .then(({ data }) => setSession(data.session))
      .catch(() => { setSession(null); setAccountError(true); }); // can't reach auth → continue as guest
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      if (!newSession) {
        setUserPlan("free");
        setUsage({});
        setProfileReady(false);
      }
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  // Logged in → close the login screen. Logged out → go back to the first tool.
  useEffect(() => {
    if (session) setShowAuth(false);
    if (session === null) setActive("chat");
  }, [session]);

  // Sidebar history: last 50 searches for the logged-in user
  useEffect(() => {
    if (!session) { setRecent([]); setRecentLoaded(false); setEntry(null); return; }
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await withTimeout(
          supabase.from("chat_history").select("id, tool_id, input, output, created_at")
            .eq("user_id", session.user.id).order("created_at", { ascending: false }).limit(50), 8000);
        if (error) throw error;
        if (!cancelled) setRecent(data || []);
      } catch { /* history is optional — the app works without it */ }
      finally { if (!cancelled) setRecentLoaded(true); }
    })();
    return () => { cancelled = true; };
  }, [session]);

  const addRecent = (row) => setRecent(prev => [row, ...prev.filter(r => r.id !== row.id)].slice(0, 50));
  const removeRecent = (id) => { setRecent(prev => prev.filter(r => r.id !== id)); setEntry(e => (e && e.id === id ? null : e)); };
  const openEntry = (row) => { setEntry(row); setActive(row.tool_id); };
  const selectTool = (id) => { setEntry(null); setActive(id); };

  // Load usage: from Supabase for logged-in users, from this browser for guests
  useEffect(() => {
    if (session === undefined) return; // still checking auth
    if (session === null) {
      setUsage(readGuestUsage());
      return;
    }
    (async () => {
      try {
        setAccountError(false);
        const { data: profile } = await withTimeout(
          supabase.from("profiles").select("plan").eq("id", session.user.id).single(), 8000);
        if (profile) setUserPlan(profile.plan);

        const { data: usageRow } = await withTimeout(
          supabase.from("usage").select("count").eq("user_id", session.user.id).eq("date", todayISO).single(), 8000);
        setUsage(prev => ({ ...prev, [todayKey]: usageRow?.count || 0 }));
      } catch {
        // Supabase unreachable (paused project, outage, bad network): open the app anyway on the free plan
        setAccountError(true);
      } finally {
        setProfileReady(true); // always leave the loading screen
      }
    })();
  }, [session]);

  const dailyLimit = isGuest
    ? GUEST_DAILY_LIMIT
    : userPlan === "free" ? 4 : userPlan === "starter" ? 30 : "Unlimited";
  const usedToday = usage[todayKey] || 0;

  const recordUsage = async () => {
    const newCount = (usage[todayKey] || 0) + 1;
    setUsage(prev => ({ ...prev, [todayKey]: newCount }));
    if (session) {
      await supabase.from("usage").upsert(
        { user_id: session.user.id, date: todayISO, count: newCount },
        { onConflict: "user_id,date" }
      );
    } else {
      writeGuestUsage({ [todayKey]: newCount }); // only today's count is kept
    }
  };

  const updatePlan = async (p) => {
    if (!session) { setShowAuth(true); return; }
    setUserPlan(p);
    if (session) {
      await supabase.from("profiles").update({ plan: p }).eq("id", session.user.id);
    }
  };

  const limitReached = dailyLimit !== "Unlimited" && usedToday >= dailyLimit;

  const activeTool = TOOLS.find(t => t.id === active);
  const categories = ["Core", "Compliance", "Communication", "Operations", "Reporting", "Planning", "Audit"];

  const isLocked = (t) => !hasAccess(userPlan, t.minPlan) || (isGuest && !GUEST_TOOLS.includes(t.id));

  const renderMain = () => {
    if (active === "history") {
      return session
        ? <HistoryView key={session.user.id} session={session} onOpenEntry={openEntry} onDeleted={removeRecent} />
        : <GuestGatePanel tool={{ icon: "🕘", name: "My History" }} onLogin={() => setShowAuth(true)} />;
    }
    if (active === "pricing") {
      return <PricingView userPlan={userPlan} onSelectPlan={(p) => { updatePlan(p); }} />;
    }
    if (!activeTool) return null;
    if (isGuest && !GUEST_TOOLS.includes(activeTool.id)) {
      return <GuestGatePanel tool={activeTool} onLogin={() => setShowAuth(true)} />;
    }
    if (!hasAccess(userPlan, activeTool.minPlan)) {
      return <LockedPanel tool={activeTool} onUpgrade={(p) => updatePlan(p)} />;
    }
    const limitPanel = !limitReached ? null : isGuest ? (
<div style={{ padding: 40, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", textAlign: "center" }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🎉</div>
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>You've used your {GUEST_DAILY_LIMIT} free guest queries today</div>
          <div style={{ fontSize: 13, color: C.muted, marginBottom: 24, maxWidth: 380 }}>
            Create a free account to keep going — 4 queries a day, saved history, and access to the document tools.
          </div>
          <button onClick={() => setShowAuth(true)} style={{
            padding: "10px 22px", borderRadius: 10, border: "none",
            background: `linear-gradient(135deg, ${C.accent}, #105139)`,
            color: "white", fontWeight: 700, cursor: "pointer", fontSize: 13
          }}>Create free account →</button>
        </div>
    ) : (
<div style={{ padding: 40, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", textAlign: "center" }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>⏳</div>
          <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>You've used your {dailyLimit} free queries today</div>
          <div style={{ fontSize: 13, color: C.muted, marginBottom: 24, maxWidth: 360 }}>
            Upgrade to Pro for unlimited access, or grab a ₹49 single-task pack right now.
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button onClick={() => updatePlan("pro")} style={{ padding: "10px 22px", borderRadius: 10, border: "none", background: `linear-gradient(135deg, ${C.green}, #176b3a)`, color: "white", fontWeight: 700, cursor: "pointer", fontSize: 13 }}>Upgrade to Pro — ₹199/mo →</button>
            <button onClick={() => updatePlan("payonce")} style={{ padding: "10px 22px", borderRadius: 10, border: `1px solid ${C.pink}`, background: "transparent", color: C.pink, fontWeight: 700, cursor: "pointer", fontSize: 13 }}>Buy 1 task — ₹49</button>
          </div>
        </div>
    );
    return <ToolPanel key={`${activeTool.id}-${session?.user?.id || "guest"}-${entry?.id || "new"}`} tool={activeTool} userPlan={userPlan} onUse={recordUsage} session={session} blocked={limitReached} limitPanel={limitPanel} initial={entry && entry.tool_id === activeTool.id ? entry : null} onSaved={addRecent} />;
  };

  if (session === undefined || (session && !profileReady)) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: C.bg, color: C.muted, fontFamily: "'Inter','DM Sans',system-ui,sans-serif" }}>
        <Spinner label="Loading..." />
      </div>
    );
  }

  if (!session && showAuth) {
    return <Auth onBack={() => setShowAuth(false)} />;
  }

  return (
    <div style={{ display: "flex", height: "100vh", background: C.bg, color: C.text, fontFamily: "'Inter','DM Sans',system-ui,sans-serif", overflow: "hidden" }}>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-thumb { background: ${C.border}; border-radius: 4px; }
        input::placeholder, textarea::placeholder { color: ${C.dim}; }
      `}</style>

      {/* SIDEBAR */}
      <div style={{ width: 262, background: C.surface, borderRight: `1px solid ${C.border}`, display: "flex", flexDirection: "column", flexShrink: 0 }}>
        <div style={{ padding: "18px 16px", borderBottom: `1px solid ${C.border}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: 9, background: `linear-gradient(135deg, ${C.accent}, #105139)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15 }}>₹</div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 15, letterSpacing: -0.5 }}>AIRupee Finance AI</div>
              <div style={{ fontSize: 9, color: C.muted }}>{TOOLS.length} tools · Gemini + Claude</div>
            </div>
          </div>
        </div>

        <nav style={{ flex: "0 1 auto", minHeight: 120, padding: "8px 8px", display: "flex", flexDirection: "column", gap: 6, overflowY: "auto" }}>
          {categories.map(cat => {
            const toolsInCat = TOOLS.filter(t => t.category === cat);
            if (toolsInCat.length === 0) return null;
            return (
              <div key={cat}>
                <div style={{ fontSize: 9, fontWeight: 800, color: C.dim, letterSpacing: 1, padding: "0 8px", marginBottom: 2 }}>{cat.toUpperCase()}</div>
                {toolsInCat.map(t => {
                  const locked = isLocked(t);
                  return (
                    <button key={t.id} onClick={() => selectTool(t.id)} style={{
                      display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", borderRadius: 8, width: "100%",
                      border: "none", background: active === t.id && !entry ? C.tint : "transparent",
                      color: active === t.id ? C.accentLight : locked ? C.dim : C.muted, cursor: "pointer", textAlign: "left",
                      borderLeft: active === t.id ? `3px solid ${C.accent}` : "3px solid transparent",
                    }}>
                      <span style={{ fontSize: 14 }}>{t.icon}</span>
                      <span style={{ fontSize: 11.5, fontWeight: active === t.id ? 700 : 500, flex: 1, lineHeight: 1.3 }}>{t.name}</span>
                      {locked && <span style={{ fontSize: 10 }}>🔒</span>}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <RecentSidebar session={session} recent={recent} loaded={recentLoaded} activeId={entry?.id}
          onOpen={openEntry} onViewAll={() => { setEntry(null); setActive("history"); }} onLogin={() => setShowAuth(true)} />

        <div style={{ padding: "8px", borderTop: `1px solid ${C.border}`, marginTop: "auto" }}>
          <button onClick={() => setActive("pricing")} style={{
            width: "100%", padding: "7px 12px", borderRadius: 8, border: `1px solid ${C.green}`,
            background: active === "pricing" ? `${C.green}22` : "transparent", color: C.greenLight,
            cursor: "pointer", fontSize: 12, fontWeight: 700, marginBottom: 6
          }}>💳 Plans & Pricing</button>
          {session ? (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span title={session.user.email} style={{ flex: 1, minWidth: 0, fontSize: 10.5, color: C.dim, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{session.user.email}</span>
              <button onClick={() => supabase.auth.signOut()} style={{
                padding: "4px 10px", borderRadius: 7, border: `1px solid ${C.border}`,
                background: "transparent", color: C.muted, cursor: "pointer", fontSize: 11, fontWeight: 600
              }}>Log out</button>
            </div>
          ) : (
            <button onClick={() => setShowAuth(true)} style={{
              width: "100%", padding: "7px 12px", borderRadius: 8, border: `1px solid ${C.accent}`,
              background: `${C.accent}18`, color: C.accentLight, cursor: "pointer", fontSize: 12, fontWeight: 700
            }}>Log in / Sign up free</button>
          )}
        </div>
      </div>

      {/* MAIN */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ padding: "14px 24px", borderBottom: `1px solid ${C.border}`, display: "flex", alignItems: "center", gap: 12, background: C.surface }}>
          <span style={{ fontSize: 20 }}>{active === "pricing" ? "💳" : active === "history" ? "🕘" : activeTool?.icon}</span>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{active === "pricing" ? "Plans & Pricing" : active === "history" ? "My History" : activeTool?.name}</div>
            <div style={{ fontSize: 11, color: C.muted }}>{active === "pricing" ? "Compare plans and switch anytime" : active === "history" ? "Everything you've asked, across all tools" : activeTool?.desc}</div>
          </div>
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, background: `${PLANS[userPlan].color}18`, border: `1px solid ${PLANS[userPlan].color}40`, padding: "4px 10px", borderRadius: 16 }}>
              <div style={{ width: 6, height: 6, borderRadius: "50%", background: PLANS[userPlan].color }} />
              <span style={{ fontSize: 11, color: PLANS[userPlan].color, fontWeight: 700 }}>{isGuest ? "GUEST" : PLANS[userPlan].name}</span>
            </div>
          </div>
        </div>

        {accountError && (
          <div style={{ padding: "8px 24px", background: `${C.amber}18`, borderBottom: `1px solid ${C.amber}40`, color: C.amber, fontSize: 12 }}>
            We couldn't reach your account right now, so your plan and history may not show. You can keep using the free tools — please try again shortly.
          </div>
        )}
        {active !== "pricing" && active !== "history" && <UsageBar userPlan={userPlan} used={usedToday} limit={dailyLimit} isGuest={isGuest} onLogin={() => setShowAuth(true)} />}

        <div style={{ flex: 1, overflow: "hidden" }}>
          {renderMain()}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return <ErrorBoundary><FinanceAIApp /></ErrorBoundary>;
}
