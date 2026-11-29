# CareGap — Technical Implementation Document

> **Patient Handoff Summarizer** | IBM SkillsBuild AI Experiential Learning Lab
> Stack: React + Vite + TypeScript, IBM watsonx.ai Runtime on IBM Cloud, Mistral Small 3.1, Vercel
> Build target: working MVP in one day

---

## 1. Overview

CareGap transforms dense hospital discharge summaries into plain-language summaries, an actionable "what to do next" checklist, and a grounded Q&A chatbot. The UI presents the patient-friendly plan alongside the original clinical text. The live model is **Mistral Small 3.1** (`mistralai/mistral-small-3-1-24b-instruct-2503`), called through **IBM watsonx.ai Runtime on IBM Cloud**. **Vercel** hosts the frontend and runs the API functions.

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
                                    │  IBM watsonx.ai Runtime         │
                                    │  Mistral Small 3.1 chat model   │
                                    └─────────────────────────────────┘
```

**Key decisions:**
- **Proxy layer required** — never expose the IBM API key in the browser. A 30-line serverless function is enough.
- **No vector DB in MVP** — discharge notes are short (<5k tokens). Pass the full document in every chat call as context. RAG is a stretch goal / writeup talking point.
- **Structured output via prompts and validation** — ask the model to return JSON, strip code fences, validate with Zod, and retry once when output is invalid. Sample plans are cached as a fallback if the live API fails.
- **watsonx Assistant is optional and not integrated** — the current custom chat UI calls `/api/ask`, which uses watsonx.ai Runtime and checks model citations against the source note.

---

## 3. Tech Stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | React 19 + Vite + TypeScript | Frontend is built as a Vite app |
| Styling | Custom CSS | Responsive styles in `src/index.css` |
| Icons | lucide-react | Used directly by the app |
| State | React `useState` / `useReducer` | No Redux needed |
| API client | `fetch` wrapped in a typed helper | Keep it simple |
| Validation | Zod | Validate model output and API requests |
| Backend | Vercel serverless functions (`/api/*`) | Keep IBM credentials server-side |
| Model | `mistralai/mistral-small-3-1-24b-instruct-2503` | Available to the configured watsonx.ai project |
| IBM service | watsonx.ai Runtime on IBM Cloud | WML instance is associated with the project |
| Auth (IBM) | IBM Cloud IAM API key → bearer token exchange | Token cached server-side |
| Hosting | Vercel | Serves the frontend and API functions |
| Print | Browser print stylesheet | Print-ready care plan; no PDF library required |

---

## 4. Current Repository Layout

```
caregap/
├── api/
│   ├── ask.ts             # POST /api/ask
│   └── simplify.ts        # POST /api/simplify
├── server/
│   └── ibm.ts             # IBM IAM token + watsonx.ai request
├── src/
│   ├── App.tsx            # UI and client-side flow
│   ├── index.css          # Responsive and print styles
│   └── lib/
│       ├── samples.ts     # Synthetic examples and cached answers
│       └── types.ts       # Zod schemas and TypeScript types
├── .env.example           # Server-side IBM configuration template
├── README.md
└── package.json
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

`cachedResult` and `cachedQA` are stored with the three synthetic examples in `src/lib/samples.ts`. If live simplification fails for an unchanged sample, the UI shows its prepared care plan. Prepared sample questions also use cached answers.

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

export async function callWatsonx(system: string, user: string, maxTokens = 1500) {
  const token = await getIamToken();
  const url = `${process.env.WATSONX_URL}/ml/v1/text/chat?version=2024-05-31`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model_id: process.env.WATSONX_MODEL_ID, // mistralai/mistral-small-3-1-24b-instruct-2503
      project_id: process.env.WATSONX_PROJECT_ID,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      max_tokens: maxTokens,
      temperature: 0.2,
    }),
  });
  if (!res.ok) throw new Error(`watsonx ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.choices[0].message.content as string;
}
```

> The current implementation relies on prompt instructions, fence stripping, Zod validation, and one retry; it does not request JSON mode. Confirm `WATSONX_MODEL_ID` is available to the associated project when changing models.

### 7.2 `api/simplify.ts`

```ts
export default async function handler(req, res) {
  const { rawText } = req.body;
  if (!rawText || rawText.length > 20_000) return res.status(400).json({ error: "invalid input" });
  try {
    const raw = await callWatsonx(SIMPLIFY_SYSTEM, SIMPLIFY_USER(rawText));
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
- The API currently sets `X-Content-Source: granite`, a legacy value from the initial Granite configuration. Update this header to match the configured model or provider before presenting it as model attribution.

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

- **Sample picker and uploader** — three cards with title + 1-line description, a `<textarea>`, and file upload/drop support for `.txt`, `.md`, `.pdf`, `.doc`, `.docx`, and `.rtf`. Extract document text in the browser; scanned PDFs without a text layer require OCR before upload.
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
| **0:00–0:30** | Scaffold Vite and React. The current app uses custom CSS rather than Tailwind or shadcn/ui. |
| **0:30–1:30** | Backend: IBM IAM token + watsonx.ai Runtime chat call. Test with `curl` against a synthetic discharge note. |
| **1:30–3:00** | Frontend shell: two-pane layout, sample picker, loading states. Wire `/api/simplify`. |
| **3:00–4:00** | `ChecklistSection` + chat panel + `/api/ask`. Hover-highlight. |
| **4:00–4:30** | Generate and commit `cachedResult` / `cachedQA` for all 3 samples. Wire cache fallback. |
| **4:30–5:30** | Polish pass (badges, copy buttons, print CSS, empty states). |
| **5:30–6:30** | Write the 1-page rubric-mapped submission doc + record the 2-min demo video. |
| **6:30–7:00** | Buffer / submit early. |

**Original cut-lines if behind schedule:** PDF export → chat `history` support → hover-highlight → 3rd sample → watsonx Assistant integration. The implemented app includes the print stylesheet, chat history, highlighting, and three samples; watsonx Assistant remains a stretch goal.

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
| **Completeness & feasibility (5)** | Working end-to-end demo; IBM Cloud IAM authenticates server-side requests, and IBM watsonx.ai Runtime serves Mistral Small 3.1 for generation. Vercel hosts the frontend and API functions. Grounded JSON contract with validation + sample cache fallback. |
| **Creativity & innovation (5)** | Not a chatbot wrapper — targets a measurable clinical outcome (readmission reduction) with a comprehension-score evaluation plan and hover-linked provenance between source and output. |
| **Design & usability (5)** | Two-pane diff view, hover-highlight provenance, suggested questions, print-ready care plan, 6th-grade reading-level badge. Designed for a low-health-literacy, post-hospital user. |
| **Effectiveness & efficiency (5)** | Addresses a high-priority problem. Proposed measures: pre/post comprehension quiz and 30-day readmission rate. Possible extensions: FHIR ingestion, multilingual generation with a suitable watsonx.ai model, and watsonx Assistant integration for production chat. |

---

## 12. Stretch Goals (mention, don't build)

- **True RAG**: chunk the document, embed via watsonx embeddings, retrieve top-k for each question. Reduces token cost and improves grounding on long notes.
- **watsonx Assistant integration**: replace custom chat UI; use Assistant actions to call `/api/ask` as a custom extension.
- **FHIR ingestion**: pull `DocumentReference` resources directly from an EHR sandbox.
- **Multilingual output**: use a watsonx.ai model with validated Spanish/Chinese capabilities for limited-English-proficiency patients.
- **Clinician review loop**: flag low-confidence summaries for nurse review before patient delivery.
- **Evaluation harness**: 20 synthetic notes × comprehension quiz → report comprehension lift.

---

## 13. Definition of Done

- [x] Three synthetic samples and prepared cached plans/questions are included.
- [x] Production `/api/simplify` and `/api/ask` smoke-tested with synthetic input; both returned HTTP 200 with valid output and a source citation.
- [x] Disclaimer banner and per-plan disclaimer are implemented.
- [x] Demo polish implemented: medication source highlighting, suggested questions, reading-level badge, copy, and print stylesheet.
- [ ] Verify each sample live and confirm end-to-end response time is under 8 seconds.
- [ ] Verify sample cache fallback by making the live API fail.
- [ ] Check the deployed URL in an incognito window on a fresh device.
- [ ] Record a 2-minute demo video showing sample selection → simplify → checklist → chat → source highlight.
- [ ] Create the one-page rubric-mapped submission write-up from §11.

Local build and lint checks could not be completed in the current development environment because installed native Vite/Oxlint bindings fail macOS code-signature validation. The production API smoke tests above passed.

---

**Submission focus:** demonstrate the working IBM watsonx.ai Runtime integration, source-grounded answers, medication-to-source highlighting, and cached sample fallback. Finish the video and rubric-mapped write-up before submission.
