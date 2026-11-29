import type { VercelRequest, VercelResponse } from '@vercel/node'
import { z } from 'zod'

const WatsonxResponseSchema = z.object({
  choices: z.array(z.object({
    message: z.object({ content: z.string() }),
  })).min(1),
})

const requestCounts = new Map<string, { count: number; resetAt: number }>()
let cachedToken: { token: string; expiresAt: number } | null = null

export function guardRequest(req: VercelRequest, res: VercelResponse) {
  res.setHeader('X-Content-Source', 'granite')
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    res.status(405).json({ error: 'method_not_allowed' })
    return false
  }

  const now = Date.now()
  const forwardedFor = req.headers['x-forwarded-for']
  const forwardedAddress = Array.isArray(forwardedFor) ? forwardedFor.join(',') : forwardedFor
  const ip = forwardedAddress?.split(',').pop()?.trim() || req.socket.remoteAddress || 'unknown'
  const previous = requestCounts.get(ip)
  if (!previous || previous.resetAt <= now) {
    requestCounts.set(ip, { count: 1, resetAt: now + 60_000 })
    for (const [key, entry] of requestCounts) {
      if (entry.resetAt <= now) requestCounts.delete(key)
    }
    return true
  }
  if (previous.count >= 5) {
    res.setHeader('Retry-After', Math.ceil((previous.resetAt - now) / 1000))
    res.status(429).json({ error: 'rate_limit_exceeded' })
    return false
  }
  previous.count += 1
  return true
}

async function getIamToken() {
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.token

  const apiKey = process.env.IBM_API_KEY
  if (!apiKey) throw new Error('IBM_API_KEY is not configured.')

  const response = await fetch('https://iam.cloud.ibm.com/identity/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ibm:params:oauth:grant-type:apikey',
      apikey: apiKey,
    }),
    signal: AbortSignal.timeout(8_000),
  })
  if (!response.ok) throw new Error(`IBM IAM token request failed (${response.status}).`)

  const data = z.object({
    access_token: z.string().min(1),
    expires_in: z.number().positive(),
  }).parse(await response.json())
  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + Math.max(data.expires_in - 300, 60) * 1000,
  }
  return cachedToken.token
}

export async function callGranite(
  system: string,
  messages: { role: 'user' | 'assistant'; content: string }[],
  maxTokens = 1_800,
) {
  const projectId = process.env.WATSONX_PROJECT_ID
  const baseUrl = process.env.WATSONX_URL
  if (!projectId || !baseUrl) throw new Error('watsonx.ai is not configured.')

  const token = await getIamToken()
  const url = `${baseUrl.replace(/\/+$/, '')}/ml/v1/text/chat?version=2024-05-31`
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model_id: process.env.WATSONX_MODEL_ID ?? 'ibm/granite-3-8b-instruct',
      project_id: projectId,
      messages: [{ role: 'system', content: system }, ...messages],
      max_tokens: maxTokens,
      temperature: 0.2,
    }),
    signal: AbortSignal.timeout(20_000),
  })
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 600)
    throw new Error(`watsonx request failed (${response.status}): ${detail}`)
  }

  const result = WatsonxResponseSchema.parse(await response.json())
  return result.choices[0].message.content
}

export function stripFences(value: string) {
  return value.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
}

export function failModelRequest(res: VercelResponse, error?: unknown) {
  if (error) console.error('[model_unavailable]', error instanceof Error ? error.message : error)
  res.status(502).json({ error: 'model_unavailable', detail: 'The care plan service is temporarily unavailable.' })
}
