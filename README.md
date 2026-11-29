# CareGap

CareGap turns hospital discharge notes into a plain-language care plan with a medication checklist, follow-up reminders, warning signs, and source-grounded questions. The included examples are synthetic.

## Run locally

Requirements: [Bun](https://bun.sh/) and (for live AI) an IBM watsonx.ai project.

```sh
bun install
bun run dev
```

The sample care plans and prepared questions work without API credentials. To enable live simplification and Q&A, copy `.env.example` to `.env.local` and add your IBM API key, watsonx project ID, and region URL. Keep these values server-side; never add them to `VITE_*` variables.

The `/api/simplify` and `/api/ask` endpoints are Vercel serverless functions. Use `vercel dev` to exercise them locally; Vite's development server serves the frontend but does not execute Vercel functions.

## Build

```sh
bun run build
bun run lint
```

## Safety and privacy

CareGap is a demo and not medical advice. Confirm medication and care instructions with a clinician; call 911 in an emergency. Do not enter real patient information. API routes do not persist document text and enforce input limits, basic per-IP rate limiting, schema validation, and source checks for medication names and answer citations.
