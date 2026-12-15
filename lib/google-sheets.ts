import { createSign } from "crypto"

// Minimal Google Sheets API client using a service account (no extra packages).
// Env vars (Vercel → Settings → Environment Variables):
//   GOOGLE_SERVICE_ACCOUNT_EMAIL  e.g. pouchamama-site@my-project.iam.gserviceaccount.com
//   GOOGLE_PRIVATE_KEY            the "private_key" value from the JSON key file
//   INVENTORY_SHEET_ID            the ID in the sheet's URL (between /d/ and /edit)

const SHEETS_API = process.env.GOOGLE_SHEETS_API_BASE ?? "https://sheets.googleapis.com"
const TOKEN_URL = process.env.GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token"
const SCOPE = "https://www.googleapis.com/auth/spreadsheets"

let cached: { token: string; expires: number } | null = null

export function sheetsConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY && process.env.INVENTORY_SHEET_ID,
  )
}

/**
 * Accepts GOOGLE_PRIVATE_KEY pasted in any of the usual ways: the private_key
 * value with or without quotes/comma, with "\n" text or real line breaks or
 * spaces, or even the whole JSON key file. Rebuilds a clean PEM key from it.
 */
function credentials(): { email: string; key: string } {
  let raw = (process.env.GOOGLE_PRIVATE_KEY ?? "").trim()
  let email = (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? "").trim()

  if (raw.startsWith("{")) {
    try {
      const json = JSON.parse(raw)
      raw = json.private_key ?? raw
      // The key file's own email always matches its key, so prefer it.
      email = json.client_email || email
    } catch {
      // not valid JSON; fall through and extract the key text below
    }
  }

  const body = raw
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----/g, "")
    .replace(/[^A-Za-z0-9+/=]/g, "") // drop quotes, commas, spaces, line breaks
  const lines = body.match(/.{1,64}/g) ?? []
  const key = `-----BEGIN PRIVATE KEY-----\n${lines.join("\n")}\n-----END PRIVATE KEY-----\n`
  return { email, key }
}

const b64url =(input: string | Buffer) =>
  Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")

async function accessToken(): Promise<string> {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token

  const { email, key } = credentials()
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))
  const claims = b64url(JSON.stringify({ iss: email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 }))
  const signature = b64url(createSign("RSA-SHA256").update(`${header}.${claims}`).sign(key))

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${signature}`,
    }),
    signal: AbortSignal.timeout(10_000),
  })
  const data = await res.json()
  if (!res.ok || !data.access_token) throw new Error(`Google auth failed: ${JSON.stringify(data)}`)
  cached = { token: data.access_token, expires: Date.now() + (data.expires_in ?? 3600) * 1000 }
  return cached.token
}

async function call(path: string, init: RequestInit = {}) {
  const token = await accessToken()
  const id = process.env.INVENTORY_SHEET_ID!
  const res = await fetch(`${SHEETS_API}/v4/spreadsheets/${id}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(`Sheets API ${res.status}: ${JSON.stringify(data)}`)
  return data
}

export type Cell = string | number | boolean | null

export async function getValues(range: string): Promise<Cell[][]> {
  const data = await call(`/values/${encodeURIComponent(range)}?valueRenderOption=UNFORMATTED_VALUE`)
  return data.values ?? []
}

export async function batchUpdateValues(updates: { range: string; values: Cell[][] }[]) {
  if (updates.length === 0) return
  await call(`/values:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({ valueInputOption: "RAW", data: updates }),
  })
}

export async function appendRows(range: string, rows: Cell[][]) {
  if (rows.length === 0) return
  await call(`/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, {
    method: "POST",
    body: JSON.stringify({ values: rows }),
  })
}
