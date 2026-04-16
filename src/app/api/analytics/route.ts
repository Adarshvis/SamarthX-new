import { NextRequest, NextResponse } from 'next/server'

const SUPERSET_BASE_URL = (process.env.SUPERSET_BASE_URL || '').replace(/\/+$/, '')
const SUPERSET_USERNAME = process.env.SUPERSET_USERNAME || ''
const SUPERSET_PASSWORD = process.env.SUPERSET_PASSWORD || ''
const SUPERSET_PROVIDER = process.env.SUPERSET_PROVIDER || 'db'

interface TokenCache {
  accessToken: string
  expiresAt: number
}

class SupersetApiError extends Error {
  status: number
  details?: string

  constructor(message: string, status: number, details?: string) {
    super(message)
    this.name = 'SupersetApiError'
    this.status = status
    this.details = details
  }
}

let tokenCache: TokenCache | null = null

async function getAccessToken(): Promise<string> {
  if (tokenCache && Date.now() < tokenCache.expiresAt - 60_000) {
    return tokenCache.accessToken
  }

  const res = await fetch(`${SUPERSET_BASE_URL}/api/v1/security/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: SUPERSET_USERNAME,
      password: SUPERSET_PASSWORD,
      provider: SUPERSET_PROVIDER,
      refresh: true,
    }),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new SupersetApiError('Superset login failed.', res.status, text)
  }

  const data = await res.json()
  const accessToken = data.access_token as string

  tokenCache = { accessToken, expiresAt: Date.now() + 55 * 60 * 1000 }
  return accessToken
}

/**
 * POST /api/analytics
 *
 * Generates a Superset guest token for embedded dashboard rendering.
 * Superset credentials come from .env — the frontend only sends the embed UUID.
 *
 * Body: { embedUuid: string }
 */
export async function POST(req: NextRequest) {
  try {
    if (!SUPERSET_BASE_URL || !SUPERSET_USERNAME || !SUPERSET_PASSWORD) {
      return NextResponse.json(
        { error: 'Superset is not configured. Set SUPERSET_* env vars.' },
        { status: 500 },
      )
    }

    const body = await req.json()
    const { embedUuid } = body

    if (!embedUuid) {
      return NextResponse.json({ error: 'Embed UUID is required.' }, { status: 400 })
    }

    const accessToken = await getAccessToken()

    const guestTokenRes = await fetch(`${SUPERSET_BASE_URL}/api/v1/security/guest_token/`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        user: { username: 'guest', first_name: 'Guest', last_name: 'User' },
        resources: [{ type: 'dashboard', id: embedUuid }],
        rls: [],
      }),
    })

    if (!guestTokenRes.ok) {
      const text = await guestTokenRes.text()
      if (guestTokenRes.status === 403) {
        throw new SupersetApiError(
          'Superset denied guest token generation. Verify Superset role permissions for embedded dashboards and guest access settings.',
          403,
          text,
        )
      }
      throw new SupersetApiError('Failed to generate Superset guest token.', guestTokenRes.status, text)
    }

    const guestData = await guestTokenRes.json()
    return NextResponse.json({ token: guestData.token })
  } catch (err: any) {
    console.error('Analytics API error:', err)
    if (err instanceof SupersetApiError) {
      return NextResponse.json(
        {
          error: err.message,
          status: err.status,
          details: err.details,
          hint:
            err.status === 403
              ? 'In Superset, ensure embedding is enabled, the dashboard is shared for embedding, and the login user can call SecurityRestApi.guest_token.'
              : undefined,
        },
        { status: err.status },
      )
    }
    return NextResponse.json(
      { error: err.message || 'Failed to generate guest token.' },
      { status: 500 },
    )
  }
}
