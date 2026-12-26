// Voice profiles — one list per learning language, each pointing at a
// real Azure neural voice name (see api/tts.js's ALLOWED_VOICES, which
// must stay in sync with these `voice` values).
export const CHARACTERS = {
  en: [
    { id: 'sophie', name: 'Sophie', flag: '🇬🇧', accent: 'British',    emoji: '👩‍🏫', voice: 'en-GB-SoniaNeural' },
    { id: 'james',  name: 'James',  flag: '🇬🇧', accent: 'British',    emoji: '👨‍💼', voice: 'en-GB-RyanNeural' },
    { id: 'emma',   name: 'Emma',   flag: '🇺🇸', accent: 'American',   emoji: '👩‍💻', voice: 'en-US-AvaNeural' },
    { id: 'jake',   name: 'Jake',   flag: '🇺🇸', accent: 'American',   emoji: '🧑‍🎓', voice: 'en-US-AndrewNeural' },
    { id: 'zoe',    name: 'Zoe',    flag: '🇦🇺', accent: 'Australian', emoji: '👩‍🎨', voice: 'en-AU-NatashaNeural' },
  ],
  ga: [
    { id: 'orla', name: 'Orla', flag: '🇮🇪', accent: 'Irish', emoji: '👩‍🏫', voice: 'ga-IE-OrlaNeural' },
    { id: 'colm', name: 'Colm', flag: '🇮🇪', accent: 'Irish', emoji: '👨‍💼', voice: 'ga-IE-ColmNeural' },
  ],
}

export function getCharactersForLang(lang) {
  return CHARACTERS[lang] || CHARACTERS.en
}

function storageKey(lang) {
  return `eu_character_${lang}`
}

export function getSelectedCharacterId(lang) {
  return localStorage.getItem(storageKey(lang))
}

export function setSelectedCharacterId(lang, id) {
  localStorage.setItem(storageKey(lang), id)
}

// The character currently selected for this language, or its first
// (default) profile if none has been picked yet.
export function getSelectedCharacter(lang) {
  const chars = getCharactersForLang(lang)
  const id = getSelectedCharacterId(lang)
  return chars.find(c => c.id === id) || chars[0]
}
