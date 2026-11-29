# CareGap — Technical Implementation Document

> **Patient Handoff Summarizer** | IBM SkillsBuild AI Experiential Learning Lab
> Stack: React + Vite, IBM Granite (watsonx.ai), optional watsonx Assistant, deployed static
> Build target: working MVP in one day

---

## 1. Overview

CareGap transforms dense hospital discharge summaries into plain-language summaries, an actionable "what to do next" checklist, and a grounded Q&A chatbot. The UI is a **two-pane comparison**: raw clinical text on the left, patient-friendly output on the right.

**Core user flow:**

1. Landing page with three sample discharge summaries + upload/paste area
2. User selects a sample or pastes text → clicks **"Simplify"**
3. Right pane renders: plain-language summary, structured checklist (meds / follow-ups / red flags), and a chat box
4. User asks follow-up questions → answers are grounded strictly in the source document
5. Optional: "Export as PDF" / "Copy" buttons for demo polish

**Success criteria for the demo:**
- Works with all 3 bundled samples offline-from-API-failure (cached results fallback)
- End-to-end response time < 8s
- No hallucinated medication names or dosages (grounded generation + post-check)

---

## 2. Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     React SPA (Vite)                        │
│                                                             │
│  ┌──────────────┐   ┌──────────────────┐  ┌─────────────┐  │
│  │ SamplePicker │   │  SourcePane      │  │ OutputPane  │  │
│  │ / Uploader   │──▶│  (raw text)      │  │ (summary +  │  │
│  └──────────────┘   └──────────────────┘  │  checklist) │  │
│                                            └──────┬──────┘  │
│                                                   │         │
│                                            ┌──────▼──────┐  │
│                                            │  ChatPanel  │  │
│                                            └──────┬──────┘  │
└───────────────────────────────────────────────────┼─────────┘
                                                    │ HTTPS
                                    ┌───────────────▼────────────────┐
                                    │  Thin proxy (Vercel/Netlify    │
                                    │  function OR local Express)    │
                                    │  - holds IBM API key           │
                                    │  - /api/simplify               │
                                    │  - /api/ask                    │
                                    └───────────────┬────────────────┘
                                                    │
                                    ┌───────────────▼────────────────┐
                                    │  IBM watsonx.ai                 │
                                    │  Granite model (chat endpoint)  │
                                    └─────────────────────────────────┘
```

**Key decisions:**
- **Proxy layer required** — never expose the IBM API key in the browser. A 30-line serverless function is enough.
- **No vector DB in MVP** — discharge notes are short (<5k tokens). Pass the full document in every chat call as context. RAG is a stretch goal / writeup talking point.
- **Structured output via JSON mode** — ask Granite to return strict JSON; validate with Zod; fall back to cached sample if parsing fails.
- **watsonx Assistant is optional** — if time is short, the custom chat UI + Granite call satisfies "grounded Q&A." Mention Assistant integration in the writeup as the production path.

---

## 3. Tech Stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | React 18 + Vite + TypeScript | Fast dev server, trivial static deploy |
| Styling | Tailwind CSS + shadcn/ui | Polished UI in hours, not days |
| Icons | lucide-react | Ships with shadcn |
| State | React `useState` / `useReducer` | No Redux needed |
| API client | `fetch` wrapped in a typed helper | Keep it simple |
| Validation | Zod | Validate Granite JSON output |
| Backend | Vercel serverless function (`/api/*`) or Express | Holds API key |
| Model | `ibm/granite-3-8b-instruct` (or current Granite chat model on watsonx.ai) | Confirm exact model ID in your account |
| Auth (IBM) | IAM API key → bearer token exchange | Token cached server-side ~50 min |
| PDF export (stretch) | `jspdf` or browser print stylesheet | Print CSS is the 10-minute version |

---

## 4. Repository Layout

```
caregap/
├── api/
│   ├── simplify.ts        # POST /api/simplify
│   ├── ask.ts             # POST /api/ask
│   └── _ibm.ts            # shared: IAM token + watsonx call
├── public/
│   └── samples/
│       ├── cardiac.json
│       ├── diabetes.json
│       └── postop.json
├── src/
│   ├── App.tsx
│   ├── main.tsx
│   ├── components/
│   │   ├── SamplePicker.tsx
│   │   ├── SourcePane.tsx
│   │   ├── OutputPane.tsx
│   │   ├── ChecklistSection.tsx
│   │   ├── ChatPanel.tsx
│   │   └── LoadingSkeleton.tsx
│   ├── lib/
│   │   ├── api.ts         # typed client for /api/*
│   │   ├── types.ts       # Zod schemas + TS types
│   │   └── prompts.ts     # prompt templates (shared w/ server)
│   └── styles.css
├── .env.local             # IBM_API_KEY, WATSONX_PROJECT_ID, WATSONX_URL (server only)
├── package.json
└── README.md
```

---

## 5. Data Contracts

### 5.1 Sample document format (`public/samples/*.json`)

```json
{
  "id": "cardiac",
  "title": "CHF Discharge — 68F",
  "rawText": "DISCHARGE SUMMARY\nPatient: [REDACTED]...",
  "cachedResult": { /* SimplifyResponse — see 5.3 */ },
  "cachedQA": [
    { "q": "Can I drink coffee?", "a": "..." },
    { "q": "When can I drive?", "a": "..." }
  ]
}
```

`cachedResult` and `cachedQA` are pre-generated once during development and committed. **This is your demo insurance** — if the API fails during judging, you flip to cache silently.

### 5.2 Request: `POST /api/simplify`

```ts
// body
{ "rawText": string }
```

### 5.3 Response: `SimplifyResponse`

```ts
type SimplifyResponse = {
  summary: string;                    // 3–5 sentence plain-language paragraph
  checklist: {
    medications: Array<{
      name: string;                   // must appear verbatim in rawText
      plainPurpose: string;           // "helps your heart pump stronger"
      schedule: string;               // "1 tablet every morning"
      warnings: string[];             // ["avoid grapefruit", ...]
    }>;
    followUps: Array<{
      what: string;                   // "Cardiology appointment"
      when: string;                   // "within 7 days"
      where: string | null;
      notes: string | null;
    }>;
    redFlags: Array<{
      symptom: string;                // "weight gain of 3+ lbs in 24h"
      action: string;                 // "call your doctor today"
    }>;
  };
  readingLevel: "6th grade";          // self-reported
  disclaimer: string;                 // fixed string, see §8
};
```

### 5.4 Request/response: `POST /api/ask`

```ts
// body
{ "rawText": string, "history": { role: "user"|"assistant", content: string }[], "question": string }

// response
{ "answer": string, "grounded": boolean, "citedText": string | null }
```

`grounded=false` when the model determines the document doesn't contain the answer → UI shows a "not covered in your discharge notes — contact your care team" card.

---

## 6. Prompt Engineering

### 6.1 Simplification prompt (system)

```
You are a patient-education assistant. Convert clinical discharge summaries into
plain-language guidance at a 6th-grade reading level.

RULES:
- Do NOT invent medications, dosages, dates, or instructions. Only use facts present
  in the source. If a section is missing, omit it rather than guessing.
- Every medication `name` field MUST be copied verbatim from the source text.
- Use short sentences. No medical jargon without a parenthetical explanation.
- Red flags are symptoms that require immediate action; only include those explicitly
  stated or directly implied by the discharge instructions.

Return ONLY valid JSON matching this schema:
{ ...paste SimplifyResponse JSON schema... }
```

### 6.2 Simplification prompt (user)

```
DISCHARGE SUMMARY:
"""
{{rawText}}
"""

Produce the JSON object now.
```

### 6.3 Q&A prompt (system)

```
You answer patient questions about their discharge summary. Use ONLY the document
below. If the answer is not in the document, set grounded=false and do not guess.

DOCUMENT:
"""
{{rawText}}
"""

Return ONLY valid JSON: {"answer": string, "grounded": boolean, "citedText": string|null}
`citedText` must be an exact substring of the document that supports the answer.
```

### 6.4 Parsing & repair

- Strip markdown fences (` ```json `) before `JSON.parse`
- Validate with Zod
- On failure: retry once with `"Your previous output was invalid JSON. Return only JSON."` prepended
- On second failure: return cached sample result with a UI toast ("Showing a cached example — live model unavailable")

---

## 7. Backend Implementation

### 7.1 IBM token exchange (`api/_ibm.ts`)

```ts
let cachedToken: { token: string; expiresAt: number } | null = null;

async function getIamToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.token;
  const res = await fetch("https://iam.cloud.ibm.com/identity/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ibm:params:oauth:grant-type:apikey",
      apikey: process.env.IBM_API_KEY!,
    }),
  });
  const data = await res.json();
  cachedToken = { token: data.access_token, expiresAt: Date.now() + (data.expires_in - 300) * 1000 };
  return cachedToken.token;
}

export async function callGranite(system: string, user: string, maxTokens = 1500) {
  const token = await getIamToken();
  const url = `${process.env.WATSONX_URL}/ml/v1/text/chat?version=2024-05-31`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model_id: "ibm/granite-3-8b-instruct", // verify in your account
      project_id: process.env.WATSONX_PROJECT_ID,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      max_tokens: maxTokens,
      temperature: 0.2,
      response_format: { type: "json_object" }, // if supported by your model/version
    }),
  });
  if (!res.ok) throw new Error(`watsonx ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.choices[0].message.content as string;
}
```

> ⚠️ **Verify endpoint/model specifics** in your watsonx.ai project before building — the `response_format` field and exact model ID vary by Granite version. If `response_format` isn't supported, rely on the prompt + fence-stripping + retry path.

### 7.2 `api/simplify.ts`

```ts
export default async function handler(req, res) {
  const { rawText } = req.body;
  if (!rawText || rawText.length > 20_000) return res.status(400).json({ error: "invalid input" });
  try {
    const raw = await callGranite(SIMPLIFY_SYSTEM, SIMPLIFY_USER(rawText));
    const parsed = SimplifySchema.parse(JSON.parse(stripFences(raw)));
    res.json(parsed);
  } catch (e) {
    res.status(502).json({ error: "model_unavailable", detail: String(e) });
  }
}
```

### 7.3 `api/ask.ts`

Same pattern; build the document block into the system prompt, append `history` to `messages`, and append the new `question` as the final user turn.

### 7.4 Rate limiting & safety

- Add a simple in-memory per-IP counter (5 req/min) — enough for a demo.
- Cap `rawText` at 20k chars.
- Add a fixed response header `X-Content-Source: granite` for the writeup's transparency point.

---

## 8. Frontend Implementation

### 8.1 Screen states

`idle → loading → ready | error`

Use a single `useReducer` in `App.tsx`:

```ts
type State = {
  phase: "idle" | "loading" | "ready" | "error";
  rawText: string;
  result: SimplifyResponse | null;
  chat: { role: "user"|"assistant"; content: string; grounded?: boolean }[];
  usedCache: boolean;
};
```

### 8.2 Component notes

- **`SamplePicker`** — three cards with title + 1-line description. Also a `<textarea>` + drag-drop zone for paste/upload (`.txt` only; `.pdf` is a stretch goal).
- **`SourcePane`** — `<pre>`-style scrollable text, monospace, subtle background. Auto-scrolls to keep the two panes aligned on selection.
- **`OutputPane`** — three stacked sections:
  - `Summary` card with a reading-level badge
  - `ChecklistSection` — accordion or three cards: 💊 Medications / 📅 Follow-ups / 🚨 Red flags
  - **Hover-to-highlight**: hovering a medication name in the output highlights the matching substring in `SourcePane` (search by `name` string). This is the "wow" detail for judges — cheap to implement, looks highly engineered.
- **`ChatPanel`** — sticky bottom of right pane. Shows suggested questions from `cachedQA` before the user types anything. Renders `grounded=false` responses with an amber "not in your notes" card.
- **`LoadingSkeleton`** — shimmer blocks matching final layout so the 5–8s latency feels intentional.

### 8.3 The "wow" polish list (do these — they're 10 min each)

1. Hover-highlight medication names ↔ source text
2. Suggested-question chips in chat
3. Reading-level badge ("6th grade") next to the summary
4. Copy-to-clipboard button per section
5. Print stylesheet → "Print care plan" produces a clean one-pager
6. `usedCache` toast: "Live model unavailable — showing a cached example"

---

## 9. Build Plan (One Day)

| Time | Task |
|---|---|
| **0:00–0:30** | Scaffold Vite + Tailwind + shadcn. Deploy empty app to Vercel to prove the pipeline. |
| **0:30–1:30** | Backend: `_ibm.ts` token + Granite call. Test with `curl` against a hardcoded discharge note. Iterate prompts until JSON is stable across 3 runs. |
| **1:30–3:00** | Frontend shell: two-pane layout, sample picker, loading states. Wire `/api/simplify`. |
| **3:00–4:00** | `ChecklistSection` + chat panel + `/api/ask`. Hover-highlight. |
| **4:00–4:30** | Generate and commit `cachedResult` / `cachedQA` for all 3 samples. Wire cache fallback. |
| **4:30–5:30** | Polish pass (badges, copy buttons, print CSS, empty states). |
| **5:30–6:30** | Write the 1-page rubric-mapped submission doc + record the 2-min demo video. |
| **6:30–7:00** | Buffer / submit early. |

**Cut-lines if behind schedule, in order:** PDF export → chat `history` support → hover-highlight → 3rd sample → watsonx Assistant integration.

---

## 10. Safety, Privacy & Disclaimers

- All sample data must be **synthetic**. Do not use real PHI.
- Show a persistent banner: *"CareGap is a demo. Not medical advice. In an emergency call 911."*
- Include a `disclaimer` string in every `SimplifyResponse`: *"This summary was generated by AI from your discharge document and may contain errors. Confirm all medications and instructions with your care team."*
- If a user uploads text, do not persist it server-side (stateless function, no logging of body).
- Red-flag symptoms always render at the top of the checklist, visually distinct (red accent, icon).

---

## 11. Writeup Talking Points (map to rubric)

| Criterion | What to say |
|---|---|
| **Completeness & feasibility (5)** | Working end-to-end demo; named IBM products with explicit roles: Granite = generation, watsonx.ai = inference/orchestration, Bob = pair-programmer during build. Grounded JSON contract with validation + cache fallback. |
| **Creativity & innovation (5)** | Not a chatbot wrapper — targets a measurable clinical outcome (readmission reduction) with a comprehension-score evaluation plan and hover-linked provenance between source and output. |
| **Design & usability (5)** | Two-pane diff view, hover-highlight provenance, suggested questions, print-ready care plan, 6th-grade reading-level badge. Designed for a low-health-literacy, post-hospital user. |
| **Effectiveness & efficiency (5)** | Addresses a high-priority problem (avoidable readmissions cost ~$17B/yr in the US). Measurable: pre/post comprehension quiz, 30-day readmission rate. Scales: FHIR integration for EHR ingestion, Granite translation for multi-language, watsonx Assistant for production chat. |

---

## 12. Stretch Goals (mention, don't build)

- **True RAG**: chunk the document, embed via watsonx embeddings, retrieve top-k for each question. Reduces token cost and improves grounding on long notes.
- **watsonx Assistant integration**: replace custom chat UI; use Assistant actions to call `/api/ask` as a custom extension.
- **FHIR ingestion**: pull `DocumentReference` resources directly from an EHR sandbox.
- **Multilingual output**: Granite translation to Spanish/Chinese for LEP patients.
- **Clinician review loop**: flag low-confidence summaries for nurse review before patient delivery.
- **Evaluation harness**: 20 synthetic notes × comprehension quiz → report comprehension lift.

---

## 13. Definition of Done

- [ ] 3 synthetic samples load and produce valid `SimplifyResponse`
- [ ] Chat answers 2 suggested questions per sample correctly with `grounded=true`
- [ ] Cache fallback works when `/api/*` returns 502 (verified by temporarily breaking the API key)
- [ ] Disclaimer banner visible on every screen
- [ ] Deployed URL works in an incognito window on a fresh device
- [ ] 2-minute demo video recorded showing: sample select → simplify → checklist → chat → hover-highlight
- [ ] 1-page submission doc with the §11 rubric table

---

**Ship it.** The differentiator between this and every other team's chatbot is the **hover-linked provenance** + **cache fallback** + **rubric-mapped writeup**. Those three are cheap and make the submission read as engineered rather than prompted.
