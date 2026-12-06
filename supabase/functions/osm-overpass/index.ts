const OVERPASS_ENDPOINTS = new Set([
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
])

const DRIVABLE_ROADS =
  'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|' +
  'motorway_link|trunk_link|primary_link|secondary_link|tertiary_link'
const SERVER_TIMEOUT_SECONDS = 60
const UPSTREAM_TIMEOUT_MS = 60_000
const USER_AGENT =
  'WorldMapRacer/1.0 (+https://github.com/cs-440-at-uic/440-Group-5-Fall-2026)'
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS })
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405)
  }

  let body: { endpoint?: unknown; lat?: unknown; lon?: unknown; radiusMeters?: unknown }
  try {
    body = await request.json()
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400)
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400)
  }

  const { endpoint, lat, lon, radiusMeters } = body
  if (
    typeof endpoint !== 'string' ||
    !OVERPASS_ENDPOINTS.has(endpoint) ||
    typeof lat !== 'number' ||
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    typeof lon !== 'number' ||
    !Number.isFinite(lon) ||
    lon < -180 ||
    lon > 180 ||
    typeof radiusMeters !== 'number' ||
    !Number.isFinite(radiusMeters) ||
    radiusMeters < 1 ||
    radiusMeters > 5000
  ) {
    return jsonResponse({ error: 'Invalid Overpass request parameters.' }, 400)
  }

  const query = `
    [out:json][timeout:${SERVER_TIMEOUT_SECONDS}];
    way["highway"~"^(${DRIVABLE_ROADS})$"](around:${radiusMeters},${lat},${lon});
    out geom;
  `
  const controller = new AbortController()
  const abortForClient = () => controller.abort()
  request.signal.addEventListener('abort', abortForClient, { once: true })
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS)

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        'User-Agent': USER_AGENT,
      },
      body: new URLSearchParams({ data: query }),
      signal: controller.signal,
    })

    if (!response.ok) {
      const upstreamBody = await response.clone().text()
      console.error('Overpass upstream returned an error.', {
        endpoint,
        status: response.status,
        statusText: response.statusText,
        body: upstreamBody.slice(0, 1000),
      })
    }

    return new Response(response.body, {
      status: response.status,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': response.headers.get('Content-Type') ?? 'application/json',
      },
    })
  } catch (error) {
    if (controller.signal.aborted) {
      console.error('Overpass upstream request timed out.', { endpoint })
      return jsonResponse({ error: 'Overpass request timed out.' }, 504)
    }

    console.error('Overpass upstream request failed.', { endpoint, error })
    return jsonResponse({ error: 'Overpass upstream request failed.' }, 502)
  } finally {
    clearTimeout(timeoutId)
    request.signal.removeEventListener('abort', abortForClient)
  }
})
