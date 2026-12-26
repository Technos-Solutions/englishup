import { useState } from 'react'
import { useLanguage } from '../../context/LanguageContext'
import { getCharactersForLang, getSelectedCharacterId, setSelectedCharacterId } from '../../data/characters.js'
import { synthesizeSpeech } from '../../lib/azureSpeech'

const PREVIEW_TEXT = {
  en: (name) => `Hello! My name is ${name}.`,
  ga: (name) => `Dia duit! ${name} is ainm dom.`,
}

export default function VoiceSettings({ onClose }) {
  const { lang, info } = useLanguage()
  const characters = getCharactersForLang(lang)
  const [selected, setSelected] = useState(getSelectedCharacterId(lang))
  const [previewing, setPreviewing] = useState(null)

  function handleSelect(char) {
    setSelectedCharacterId(lang, char.id)
    setSelected(char.id)
  }

  async function handlePreview(char, e) {
    e.stopPropagation()
    setPreviewing(char.id)
    try {
      const text = (PREVIEW_TEXT[lang] || PREVIEW_TEXT.en)(char.name)
      const blob = await synthesizeSpeech(text, lang, char.voice)
      const audio = new Audio(URL.createObjectURL(blob))
      audio.onended = () => setPreviewing(null)
      await audio.play()
    } catch (err) {
      console.error('Voice preview failed', err)
      setPreviewing(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md p-6 shadow-xl max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold text-gray-900">⚙️ Personalització</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">✕</button>
        </div>

        <p className="text-sm font-semibold text-gray-500 mb-3">Veu del professor — {info.nativeName}</p>

        <div className="grid grid-cols-2 gap-3">
          {characters.map(char => (
            <button
              key={char.id}
              onClick={() => handleSelect(char)}
              className={`flex flex-col items-center gap-2 p-4 rounded-2xl border-2 transition-all text-center ${
                selected === char.id
                  ? 'border-indigo-500 bg-indigo-50'
                  : 'border-gray-200 hover:border-indigo-300 hover:bg-gray-50'
              }`}
            >
              <span className="text-3xl">{char.emoji}</span>
              <div>
                <p className="font-bold text-gray-900 text-sm">{char.name}</p>
                <p className="text-xs text-gray-400">{char.flag} {char.accent}</p>
              </div>
              <button
                onClick={(e) => handlePreview(char, e)}
                disabled={previewing === char.id}
                className="text-xs text-indigo-500 hover:text-indigo-700 flex items-center gap-1 disabled:opacity-50"
              >
                {previewing === char.id ? '🔊 …' : '🔊 Preview'}
              </button>
              {selected === char.id && (
                <span className="text-xs font-semibold text-indigo-600">✓ Actiu</span>
              )}
            </button>
          ))}
        </div>

        <button
          onClick={onClose}
          className="mt-5 w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 rounded-xl transition-colors"
        >
          Guardar
        </button>
      </div>
    </div>
  )
}
