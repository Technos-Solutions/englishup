import { useEffect, useState } from 'react'
import { hasVoiceForLang, isTTSSupported } from '../lib/speech'

// Reactively tracks whether the browser currently has a real TTS voice
// installed for the given language — voices load asynchronously, so this
// re-checks on the 'voiceschanged' event rather than once at import time.
export function useHasVoice(lang) {
  const [has, setHas] = useState(() => hasVoiceForLang(lang))

  useEffect(() => {
    function update() { setHas(hasVoiceForLang(lang)) }
    update()
    if (!isTTSSupported()) return
    window.speechSynthesis.addEventListener('voiceschanged', update)
    return () => window.speechSynthesis.removeEventListener('voiceschanged', update)
  }, [lang])

  return has
}
