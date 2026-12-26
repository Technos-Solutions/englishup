// Vercel serverless function — proxies text-to-speech requests to Azure
// AI Speech. Runs server-side so the Azure subscription key never reaches
// the browser, and the browser's fetch to this same-origin endpoint never
// hits a cross-origin/CORS restriction.
//
// Requires these (server-only, NOT VITE_-prefixed) env vars set in the
// Vercel project: AZURE_SPEECH_KEY, AZURE_SPEECH_REGION.

const VOICES = {
  en: { locale: 'en-GB', voice: 'en-GB-SoniaNeural' },
  ga: { locale: 'ga-IE', voice: 'ga-IE-OrlaNeural' },
}

let cachedToken = null
let tokenExpiresAt = 0

function escapeSSML(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

async function getToken(region, key) {
  const now = Date.now()
  if (cachedToken && now < tokenExpiresAt) return cachedToken

  const res = await fetch(`https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  })
  if (!res.ok) throw new Error(`Azure token request failed: ${res.status}`)

  cachedToken = await res.text()
  // Tokens are valid 10 minutes — refresh a little early to be safe.
  tokenExpiresAt = now + 9 * 60 * 1000
  return cachedToken
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  const key = process.env.AZURE_SPEECH_KEY
  const region = process.env.AZURE_SPEECH_REGION
  if (!key || !region) {
    res.status(503).json({ error: 'Azure Speech is not configured on this deployment' })
    return
  }

  const { text, lang } = req.body || {}
  if (!text || typeof text !== 'string') {
    res.status(400).json({ error: 'Missing "text"' })
    return
  }

  const voiceInfo = VOICES[lang] || VOICES.en

  try {
    const token = await getToken(region, key)
    const ssml = `<speak version='1.0' xml:lang='${voiceInfo.locale}'><voice name='${voiceInfo.voice}'><prosody rate='-8%'>${escapeSSML(text)}</prosody></voice></speak>`

    const ttsRes = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'User-Agent': 'EnjoyTalk',
      },
      body: ssml,
    })

    if (!ttsRes.ok) {
      const detail = await ttsRes.text().catch(() => '')
      console.error('Azure TTS request failed', ttsRes.status, detail)
      res.status(502).json({ error: 'Azure TTS request failed' })
      return
    }

    const audioBuffer = Buffer.from(await ttsRes.arrayBuffer())
    res.setHeader('Content-Type', 'audio/mpeg')
    res.setHeader('Cache-Control', 'no-store')
    res.status(200).send(audioBuffer)
  } catch (err) {
    console.error('tts handler failed', err)
    res.status(500).json({ error: 'TTS failed' })
  }
}
