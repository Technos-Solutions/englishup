// Client side of the Azure TTS integration — just calls our own
// same-origin /api/tts endpoint (a Vercel serverless function) and gets
// back an audio blob. No Azure key or Azure host is ever touched here.
export async function synthesizeSpeech(text, lang, voice) {
  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, lang, voice }),
  })
  if (!res.ok) throw new Error(`/api/tts failed: ${res.status}`)
  return res.blob()
}
