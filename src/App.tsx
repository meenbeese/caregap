import { useRef, useState, type ChangeEvent, type DragEvent, type FormEvent, type RefObject } from 'react'
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clipboard,
  FileText,
  HeartPulse,
  LoaderCircle,
  MessageCircle,
  Paperclip,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import {
  type AskResponse,
  AskResponseSchema,
  type ChatMessage,
  type SimplifyResponse,
  SimplifyResponseSchema,
} from './lib/types'
import { samples } from './lib/samples'

const MAX_TEXT_LENGTH = 20_000
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024
const SUPPORTED_FILE_EXTENSIONS = new Set(['txt', 'md', 'pdf', 'doc', 'docx', 'rtf'])

function App() {
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null)
  const [rawText, setRawText] = useState('')
  const [result, setResult] = useState<SimplifyResponse | null>(null)
  const [phase, setPhase] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [usedCache, setUsedCache] = useState(false)
  const [error, setError] = useState('')
  const [highlightedMedication, setHighlightedMedication] = useState<string | null>(null)
  const [chat, setChat] = useState<ChatMessage[]>([])
  const [question, setQuestion] = useState('')
  const [chatLoading, setChatLoading] = useState(false)
  const [chatError, setChatError] = useState('')
  const [copied, setCopied] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const chatEnd = useRef<HTMLDivElement>(null)
  const sourceRevision = useRef(0)
  const chatRequest = useRef(0)

  const activeSample = samples.find((sample) => sample.id === activeSampleId) ?? null
  const cachedSample = activeSample?.rawText === rawText ? activeSample : null
  const canSimplify = rawText.trim().length > 0 && rawText.length <= MAX_TEXT_LENGTH
  const suggestedQuestions = cachedSample?.cachedQA ?? []

  function chooseSample(id: string) {
    const sample = samples.find((item) => item.id === id)
    if (!sample) return
    sourceRevision.current += 1
    chatRequest.current += 1
    setActiveSampleId(sample.id)
    setRawText(sample.rawText)
    setResult(null)
    setPhase('idle')
    setUsedCache(false)
    setError('')
    setChat([])
    setChatLoading(false)
    setChatError('')
  }

  function updateSource(value: string) {
    sourceRevision.current += 1
    chatRequest.current += 1
    setRawText(value)
    setResult(null)
    setPhase('idle')
    setUsedCache(false)
    setError(value.length > MAX_TEXT_LENGTH ? 'This document is too long. Please keep it under 20,000 characters.' : '')
    setChat([])
    setChatLoading(false)
    setChatError('')
  }

  async function loadFile(file?: File) {
    if (!file) return
    const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
    if (!SUPPORTED_FILE_EXTENSIONS.has(extension)) {
      setError('Choose a .txt, .md, .pdf, .doc, .docx, or .rtf file.')
      setPhase('error')
      return
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setError('This file is too large. Please choose a file under 10 MB.')
      setPhase('error')
      return
    }

    try {
      let text: string
      if (extension === 'txt' || extension === 'md') {
        text = await file.text()
      } else {
        const { readFromFile, to_text } = await import('@transkripid/document-ocr')
        const document = await readFromFile(file, {
          maxDocumentBytes: MAX_FILE_SIZE_BYTES,
          maxPartBytes: MAX_FILE_SIZE_BYTES,
        })
        text = to_text(document)
      }

      if (!text.trim()) {
        setError(extension === 'pdf'
          ? 'No selectable text was found. This may be a scanned PDF; run OCR first or paste the text.'
          : 'No readable text was found in that file.')
        setPhase('error')
        return
      }
      if (text.length > MAX_TEXT_LENGTH) {
        setError('This document is too long. Please keep it under 20,000 characters.')
        setPhase('error')
        return
      }
      updateSource(text)
      setActiveSampleId(null)
    } catch {
      setError('We couldn’t read that file. Check that it isn’t damaged or password-protected, then try again.')
      setPhase('error')
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    void loadFile(event.target.files?.[0])
    event.target.value = ''
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    void loadFile(event.dataTransfer.files[0])
  }

  async function simplify() {
    if (!canSimplify) {
      setError(rawText.length > MAX_TEXT_LENGTH ? 'This document is too long. Please keep it under 20,000 characters.' : 'Add a discharge note or choose a sample to continue.')
      return
    }
    setPhase('loading')
    const revision = sourceRevision.current
    setError('')
    setUsedCache(false)
    setChat([])
    setChatError('')
    try {
      const response = await fetch('/api/simplify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText }),
        signal: AbortSignal.timeout(30_000),
      })
      if (!response.ok) throw new Error('The live simplifier is unavailable.')
      const parsed = SimplifyResponseSchema.safeParse(await response.json())
      if (!parsed.success) throw new Error('The simplifier returned an invalid care plan.')
      if (revision !== sourceRevision.current) return
      setResult(parsed.data)
      setPhase('ready')
    } catch (requestError) {
      if (revision !== sourceRevision.current) return
      if (cachedSample) {
        setResult(cachedSample.cachedResult)
        setPhase('ready')
        setUsedCache(true)
      } else {
        setPhase('error')
        setError(requestError instanceof Error ? requestError.message : 'Unable to simplify this document right now.')
      }
    }
  }

  async function ask(questionText: string) {
    const cleanQuestion = questionText.trim()
    if (!cleanQuestion || !rawText || chatLoading) return
    setQuestion('')
    setChatError('')
    const userMessage: ChatMessage = { role: 'user', content: cleanQuestion }
    const nextChat = [...chat, userMessage]
    const revision = sourceRevision.current
    const requestId = ++chatRequest.current
    setChat(nextChat)
    setChatLoading(true)
    try {
      let answer: AskResponse
      const cachedAnswer = cachedSample?.cachedQA.find(
        (item) => item.q.toLocaleLowerCase() === cleanQuestion.toLocaleLowerCase(),
      )
      if (cachedAnswer) {
        answer = {
          answer: cachedAnswer.a,
          grounded: true,
          citedText: cachedAnswer.citedText,
        }
      } else {
        const response = await fetch('/api/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rawText,
            question: cleanQuestion,
            history: nextChat.slice(0, -1).slice(-12).map(({ role, content }) => ({ role, content })),
          }),
          signal: AbortSignal.timeout(30_000),
        })
        if (!response.ok) throw new Error('The live Q&A service is unavailable. Try one of the prepared questions for this sample.')
        const parsed = AskResponseSchema.safeParse(await response.json())
        if (!parsed.success) throw new Error('The Q&A service returned an invalid answer.')
        answer = parsed.data
      }
      if (revision !== sourceRevision.current || requestId !== chatRequest.current) return
      setChat((messages) => [...messages, {
        role: 'assistant',
        content: answer.answer,
        grounded: answer.grounded,
        citedText: answer.citedText,
      }])
    } catch (requestError) {
      if (revision === sourceRevision.current && requestId === chatRequest.current) {
        setChatError(requestError instanceof Error ? requestError.message : 'Unable to answer that question right now.')
      }
    } finally {
      if (requestId === chatRequest.current) {
        setChatLoading(false)
        requestAnimationFrame(() => chatEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))
      }
    }
  }

  function handleQuestionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void ask(question)
  }

  async function copySummary() {
    if (!result) return
    await navigator.clipboard.writeText(`${result.summary}\n\n${result.disclaimer}`)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  const highlightedSource = highlightedMedication
    ? highlightText(rawText, highlightedMedication)
    : rawText

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="CareGap home">
          <span className="brand-mark"><HeartPulse size={19} strokeWidth={2.2} /></span>
          <span>caregap<span className="brand-period">.</span></span>
        </a>
        <div className="topbar-note"><ShieldCheck size={16} /> Private by design</div>
      </header>

      <section className="hero">
        <div className="eyebrow"><span className="eyebrow-line" /> A clearer path home</div>
        <h1>Your next steps,<br /><span>made clear.</span></h1>
        <p>Turn hospital discharge notes into a care plan you can understand and act on.</p>
        <div className="trust-note"><ShieldCheck size={15} /> Your document is only used to create this care plan.</div>
      </section>

      <div className="safety-banner" role="note">
        <span className="safety-icon"><AlertCircle size={16} /></span>
        <span><strong>CareGap is a demo, not medical advice.</strong> Confirm instructions with your care team. In an emergency, call 911.</span>
      </div>

      <section className="workspace" aria-label="Discharge note simplifier">
        <aside className="source-column">
          <div className="section-heading">
            <div>
              <span className="step-label">STEP 01</span>
              <h2>Your discharge note</h2>
            </div>
            <FileText size={19} className="heading-icon" />
          </div>
          <p className="section-description">Choose a sample or add your own note.</p>

          <div className="sample-list" aria-label="Example discharge notes">
            {samples.map((sample) => (
              <button
                className={`sample-card ${activeSampleId === sample.id ? 'selected' : ''}`}
                key={sample.id}
                onClick={() => chooseSample(sample.id)}
                type="button"
                aria-pressed={activeSampleId === sample.id}
              >
                <span className={`sample-icon ${sample.tone}`}><sample.Icon size={17} /></span>
                <span className="sample-copy"><strong>{sample.title}</strong><small>{sample.description}</small></span>
                {activeSampleId === sample.id ? <CheckCircle2 size={17} className="selected-check" /> : <ArrowRight size={15} className="sample-arrow" />}
              </button>
            ))}
          </div>

          <div
            className="source-editor"
            onDragOver={(event) => event.preventDefault()}
            onDrop={handleDrop}
          >
            <div className="editor-label">
              <span>PASTE OR UPLOAD</span>
              <span className="character-count">{rawText.length.toLocaleString()} / 20,000</span>
            </div>
            <textarea
              aria-label="Discharge note text"
              maxLength={MAX_TEXT_LENGTH}
              onChange={(event) => updateSource(event.target.value)}
              placeholder="Paste your discharge instructions here…"
              value={rawText}
            />
            <div className="editor-footer">
              <button className="upload-button" onClick={() => fileInput.current?.click()} type="button">
                <Paperclip size={14} /> Upload file
              </button>
              <input accept=".txt,.md,.pdf,.doc,.docx,.rtf,text/plain,text/markdown,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/rtf,text/rtf" aria-hidden="true" className="visually-hidden" onChange={handleFileChange} ref={fileInput} tabIndex={-1} type="file" />
              <span>TXT, MD, PDF, DOC, DOCX, RTF · or drop a file</span>
            </div>
          </div>

          {error && phase !== 'ready' && <p className="error-message" role="alert"><AlertCircle size={15} />{error}</p>}

          <button className="simplify-button" disabled={!canSimplify || phase === 'loading'} onClick={() => void simplify()} type="button">
            {phase === 'loading' ? <><LoaderCircle className="spin" size={17} /> Making your care plan…</> : <><Sparkles size={17} /> Make my care plan <ArrowRight size={16} /></>}
          </button>
          <p className="privacy-caption"><ShieldCheck size={13} /> We don’t save your discharge note.</p>
        </aside>

        <section className="output-column" aria-label="Your care plan" aria-busy={phase === 'loading'}>
          <div className="section-heading">
            <div>
              <span className="step-label">STEP 02</span>
              <h2>Your care plan</h2>
            </div>
            {result && <button className="icon-action" onClick={() => window.print()} title="Print care plan" type="button"><ArrowDownToLine size={17} /></button>}
          </div>
          {phase !== 'loading' && <p className="section-description">A simple guide to what comes next.</p>}

          {phase === 'loading' && <LoadingState />}
          {phase === 'error' && !result && <div className="empty-state"><span className="empty-icon"><AlertCircle size={22} /></span><strong>We couldn’t make your care plan</strong><p>{error}</p><span>Check your note and try again.</span></div>}
          {phase !== 'loading' && phase !== 'error' && !result && <div className="empty-state"><span className="empty-icon"><Sparkles size={22} /></span><strong>Your care plan will appear here</strong><p>Choose an example note, or paste your own, then select “Make my care plan.”</p></div>}

          {result && (
            <div className="result-content">
              {usedCache && <div className="cache-notice"><Sparkles size={15} /><span>Live AI is unavailable — showing the prepared example care plan.</span></div>}
              <article className="summary-card">
                <div className="card-overline"><span className="summary-dot" /> THE SHORT VERSION <span className="reading-badge">Easy read · ~6th grade</span></div>
                <p>{result.summary}</p>
                <div className="summary-footer">
                  <span><ShieldCheck size={13} /> Based on your discharge note</span>
                  <button className="text-action" onClick={() => void copySummary()} type="button">{copied ? <Check size={14} /> : <Clipboard size={14} />}{copied ? 'Copied' : 'Copy'}</button>
                </div>
              </article>

              {result.checklist.redFlags.length > 0 && (
                <section className="checklist-card red-flag-card">
                  <div className="checklist-heading"><span className="checklist-icon alert"><AlertCircle size={16} /></span><h3>Call for help if…</h3><span className="item-count">{result.checklist.redFlags.length}</span></div>
                  <ul>{result.checklist.redFlags.map((item, index) => <li className="red-flag-item" key={`${item.symptom}-${index}`}><span className="item-copy"><strong>{item.symptom}</strong><small>{item.action}</small></span></li>)}</ul>
                </section>
              )}

              {result.checklist.medications.length > 0 && (
                <section className="checklist-card">
                  <div className="checklist-heading"><span className="checklist-icon medicine"><HeartPulse size={16} /></span><h3>Your medications</h3><span className="item-count">{result.checklist.medications.length}</span></div>
                  <ul>{result.checklist.medications.map((medication, index) => (
                    <li
                      className="medication-item"
                      key={`${medication.name}-${index}`}
                      onMouseEnter={() => setHighlightedMedication(medication.name)}
                      onMouseLeave={() => setHighlightedMedication(null)}
                      onFocus={() => setHighlightedMedication(medication.name)}
                      onBlur={() => setHighlightedMedication(null)}
                      tabIndex={0}
                    >
                      <span className="item-copy"><strong>{medication.name}</strong><small>{medication.plainPurpose}</small><small className="schedule">{medication.schedule}</small>{medication.warnings.length > 0 && <small className="warning-copy">{medication.warnings.join(' · ')}</small>}</span>
                      <ChevronDown size={15} className="item-chevron" />
                    </li>
                  ))}</ul>
                </section>
              )}

              {result.checklist.followUps.length > 0 && (
                <section className="checklist-card">
                  <div className="checklist-heading"><span className="checklist-icon followup"><CheckCircle2 size={16} /></span><h3>Follow-up care</h3><span className="item-count">{result.checklist.followUps.length}</span></div>
                  <ul>{result.checklist.followUps.map((followUp, index) => <li className="followup-item" key={`${followUp.what}-${index}`}><span className="followup-marker">{index + 1}</span><span className="item-copy"><strong>{followUp.what}</strong><small>{followUp.when}{followUp.where ? ` · ${followUp.where}` : ''}</small>{followUp.notes && <small>{followUp.notes}</small>}</span></li>)}</ul>
                </section>
              )}

              <ChatPanel
                chat={chat}
                chatEnd={chatEnd}
                chatError={chatError}
                chatLoading={chatLoading}
                onAsk={(value) => void ask(value)}
                onQuestionChange={setQuestion}
                onSubmit={handleQuestionSubmit}
                question={question}
                suggestions={suggestedQuestions}
              />
              <p className="disclaimer"><ShieldCheck size={14} />{result.disclaimer}</p>
            </div>
          )}
        </section>

        <section className="source-preview" aria-label="Original discharge note">
          <div className="preview-heading"><span><FileText size={15} /> SOURCE NOTE</span><span>Hover a medication to see it here</span></div>
          <pre>{rawText ? highlightedSource : <span className="preview-placeholder">Your original note will appear here after you choose a sample or paste text.</span>}</pre>
        </section>
      </section>

      <footer className="site-footer"><span>CareGap <span className="brand-period">·</span> A patient handoff demo</span><span>Synthetic examples only <span className="footer-dot">•</span> Not medical advice</span></footer>
    </main>
  )
}

function ChatPanel({
  chat,
  chatEnd,
  chatError,
  chatLoading,
  onAsk,
  onQuestionChange,
  onSubmit,
  question,
  suggestions,
}: {
  chat: ChatMessage[]
  chatEnd: RefObject<HTMLDivElement | null>
  chatError: string
  chatLoading: boolean
  onAsk: (question: string) => void
  onQuestionChange: (question: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  question: string
  suggestions: { q: string; a: string; citedText: string }[]
}) {
  return (
    <section className="chat-card">
      <div className="chat-heading"><span className="checklist-icon chat-icon"><MessageCircle size={16} /></span><div><h3>Questions about your care?</h3><small>Answers are based on your discharge note.</small></div></div>
      {chat.length === 0 && suggestions.length > 0 && <div className="suggestion-list">{suggestions.map((item) => <button key={item.q} onClick={() => onAsk(item.q)} type="button">{item.q}<ArrowRight size={13} /></button>)}</div>}
      {chat.length > 0 && <div className="chat-messages">{chat.map((message, index) => (
        <div className={`message ${message.role}`} key={`${message.role}-${index}`}>
          <p>{message.content}</p>
          {message.role === 'assistant' && (
            <div className={`grounding-label ${message.grounded ? '' : 'not-grounded'}`}>
              {message.grounded ? <><ShieldCheck size={12} /> From your discharge note</> : <><AlertCircle size={12} /> Not covered in your notes — contact your care team</>}
            </div>
          )}
          {message.role === 'assistant' && message.citedText && <blockquote className="citation">“{message.citedText}”</blockquote>}
        </div>
      ))}{chatLoading && <div className="message assistant loading-message"><LoaderCircle className="spin" size={15} /> Looking in your note…</div>}<div ref={chatEnd} /></div>}
      {chatError && <p className="chat-error" role="alert">{chatError}</p>}
      <form className="chat-form" onSubmit={onSubmit}>
        <input aria-label="Ask a question about your care" onChange={(event) => onQuestionChange(event.target.value)} placeholder="Ask a question…" value={question} />
        <button aria-label="Send question" disabled={!question.trim() || chatLoading} type="submit"><Send size={16} /></button>
      </form>
    </section>
  )
}

function LoadingState() {
  return (
    <div className="loading-state" role="status" aria-live="polite">
      <span className="loading-indicator"><LoaderCircle className="spin" size={22} /></span>
      <strong>Your care plan is on its way</strong>
      <p>Reading your note and organizing the next steps.</p>
      <span className="loading-progress" aria-hidden="true"><span /></span>
      <small>Medications · follow-up care · warning signs</small>
    </div>
  )
}

function highlightText(text: string, search: string) {
  if (!search) return text
  const index = text.toLocaleLowerCase().indexOf(search.toLocaleLowerCase())
  if (index < 0) return text
  return <>{text.slice(0, index)}<mark>{text.slice(index, index + search.length)}</mark>{text.slice(index + search.length)}</>
}

export default App
