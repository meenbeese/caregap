# CareGap

CareGap turns hospital discharge notes into a plain-language care plan with a medication checklist, follow-up reminders, warning signs, and source-grounded questions. The included examples are synthetic.

## Built with IBM watsonx.ai

CareGap uses **IBM watsonx.ai Runtime on IBM Cloud** for live discharge-note simplification and question answering. The API sends requests to the watsonx.ai text chat endpoint using the configured foundation model (for example, `mistralai/mistral-small-3-1-24b-instruct-2503`) and an IBM Cloud IAM API key. The watsonx.ai project must have a Watson Machine Learning (WML) service instance associated with it.

The web app is deployed on **Vercel**. Vercel hosts the frontend and runs `/api/simplify` and `/api/ask` as serverless functions, which call IBM watsonx.ai Runtime. Set the IBM credentials and model configuration as server-side Vercel environment variables for production.

## Run locally

Requirements: [Bun](https://bun.sh/) and, for live AI, an IBM Cloud account with an IBM watsonx.ai project and associated WML instance.

```sh
bun install
bun run dev
```

The sample care plans and prepared questions work without API credentials. To enable live simplification and Q&A, copy `.env.example` to `.env.local` and set `IBM_API_KEY`, `WATSONX_PROJECT_ID`, `WATSONX_URL`, and `WATSONX_MODEL_ID`. Use a model ID available to your watsonx.ai project and the URL for its region. Keep these values server-side; never add them to `VITE_*` variables.

You can paste a note or upload `.txt`, `.md`, `.pdf`, `.doc`, `.docx`, or `.rtf` files. File text is extracted in the browser; only the extracted text is sent to the API when you request a care plan or ask a question. Scanned PDFs without a selectable text layer need OCR before upload. Files are limited to 10 MB and extracted notes to 20,000 characters.

The `/api/simplify` and `/api/ask` endpoints are Vercel serverless functions. Use `vercel dev` to exercise them locally; Vite's development server serves the frontend but does not execute Vercel functions.

## Build

```sh
bun run build
bun run lint
```

## Safety and privacy

CareGap is a demo and not medical advice. Confirm medication and care instructions with a clinician; call 911 in an emergency. Do not enter real patient information. API routes do not persist document text and enforce input limits, basic per-IP rate limiting, schema validation, and source checks for medication names and answer citations.
