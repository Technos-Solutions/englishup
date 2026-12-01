import { useState, useEffect, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useLanguage } from '../../context/LanguageContext'
import { chatWithAI, analyzeConversation, buildConversationSystem, quickCorrection, generateKeyVocabulary, suggestNextReply } from '../../lib/groq'
import { speak, stopSpeaking } from '../../lib/speech'
import { awardXP, calculateConversationXP } from '../../lib/xp'
import { getScenarios } from '../../data/content'
import { getRecentVocabulary, saveVocabulary } from '../../lib/vocabulary'
import { getPathForLang, getCompletedStepIds, getCurrentStepIndex } from '../../lib/path'
import SpeechInput from './SpeechInput'
import CorrectionPanel from './CorrectionPanel'
import TranslatableMessage from './TranslatableMessage'
import VocabWarmup from './VocabWarmup'
import NewBadge from '../ui/NewBadge'
import LevelUpModal from '../ui/LevelUpModal'

export default function ConversationEngine() {
  const { profile, refreshProfile } = useAuth()
  const { lang, info } = useLanguage()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [scenario, setScenario] = useState(null)
  const [tab, setTab] = useState('general')
  const [realtimeMode, setRealtimeMode] = useState(false)
  const [warmup, setWarmup] = useState(null)
  const [warmupWords, setWarmupWords] = useState([])
  const [warmupLoading, setWarmupLoading] = useState(false)
  const [keyVocab, setKeyVocab] = useState([])
  const [pendingMode, setPendingMode] = useState(false)
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(false)
  const [reviewedCount, setReviewedCount] = useState(0)
  const [analysis, setAnalysis] = useState(null)
  const [xpEarned, setXpEarned] = useState(0)
  const [analyzing, setAnalyzing] = useState(false)
  const [levelUp, setLevelUp] = useState(null)
  const [pathCompleted, setPathCompleted] = useState(null)
  const [helpSuggestion, setHelpSuggestion] = useState(null)
  const [helpLoading, setHelpLoading] = useState(false)
  const bottomRef = useRef(null)
  const deepLinkHandled = useRef(false)

  const order = ['A1','A2','B1','B2','C1','C2']
  const userIdx = order.indexOf(profile?.level || 'A1')

  const availableScenarios = getScenarios(lang).filter(s => {
    if (s.category === 'office-client' || s.category === 'office-provider' || s.category === 'travel') return true
    const scenarioIdx = order.indexOf(s.level)
    return scenarioIdx <= userIdx + 1
  })

  const irishPath = getPathForLang(lang)

  useEffect(() => {
    if (!profile || !irishPath.length) return
    getCompletedStepIds(profile.id, lang).then(setPathCompleted)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, lang])

  function isScenarioLocked(scenarioId) {
    if (!irishPath.length || !pathCompleted) return false
    const step = irishPath.find(s => s.type === 'scenario' && s.scenarioId === scenarioId)
    if (!step) return false
    return irishPath.indexOf(step) > getCurrentStepIndex(irishPath, pathCompleted)
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Deep-link from the learning path (/conversation?scenario=ga-cafe) —
  // jump straight into that scenario instead of showing the picker. Waits
  // for the path-lock data to resolve first so a locked scenario can't
  // slip through while pathCompleted is still null.
  useEffect(() => {
    if (deepLinkHandled.current) return
    const wanted = searchParams.get('scenario')
    if (!wanted) return
    if (irishPath.length > 0 && pathCompleted === null) return
    deepLinkHandled.current = true
    const match = getScenarios(lang).find(s => s.id === wanted)
    if (!match) return
    if (isScenarioLocked(match.id)) { navigate('/path'); return }
    startScenario(match)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathCompleted])

  async function startScenario(s) {
    if (isScenarioLocked(s.id)) { navigate('/path'); return }
    setWarmup(s)
    setWarmupLoading(true)
    setWarmupWords([])
    try {
      const words = await generateKeyVocabulary(s, profile?.level || 'A1', lang)
      setWarmupWords(words)
    } catch (err) {
      console.error('Vocab warm-up failed', err)
      setWarmupWords([])
    }
    setWarmupLoading(false)
  }

  function finishWarmup() {
    setKeyVocab(warmupWords)
    setPendingMode(warmup)
    setWarmup(null)
  }

  function confirmStart(s, withRealtime) {
    setRealtimeMode(withRealtime)
    setPendingMode(false)
    setScenario(s)
    const aiMessage = { role: 'assistant', content: s.starter }
    setMessages([aiMessage])
    speak(s.starter)
  }

  async function getHelp() {
    if (helpLoading) return
    setHelpLoading(true)
    try {
      const result = await suggestNextReply(messages, profile?.level || 'A1', scenario, lang)
      setHelpSuggestion(result)
    } catch (err) {
      console.error('getHelp failed', err)
    }
    setHelpLoading(false)
  }

  async function handleUserMessage(text, inputMode) {
    if (loading) return
    stopSpeaking()
    setHelpSuggestion(null)

    const userMsg = { role: 'user', content: text }
    const newMessages = [...messages, userMsg]
    setMessages(newMessages)
    setLoading(true)

    const systemPrompt = buildConversationSystem(profile?.level || 'A1', scenario, getRecentVocabulary(), keyVocab.map(w => w.word), lang)
    // Cap how much history we resend — otherwise every turn gets more
    // expensive than the last and long conversations hit rate/context
    // limits. The AI only needs recent context to stay coherent anyway.
    const recentMessages = newMessages.slice(-16)
    const groqMessages = [
      { role: 'system', content: systemPrompt },
      ...recentMessages.map(({ role, content }) => ({ role, content })),
    ]

    try {
      const [reply, correction] = await Promise.all([
        chatWithAI(groqMessages),
        realtimeMode ? quickCorrection(text, profile?.level || 'A1', lang) : Promise.resolve(null),
      ])
      if (correction?.has_error) {
        setMessages(prev => prev.map((m, i) =>
          i === prev.length - 1 ? { ...m, correction } : m
        ))
      }
      const aiMsg = { role: 'assistant', content: reply }
      setMessages(prev => [...prev, aiMsg])
      if (inputMode === 'voice') speak(reply)
    } catch (err) {
      console.error('chatWithAI failed', err)
      let detail = err?.error?.error?.message
      if (!detail && err?.message) {
        const match = err.message.match(/\{.*\}/s)
        try { detail = match ? JSON.parse(match[0])?.error?.message : null } catch {}
        detail = detail || err.message
      }
      const content = detail ? `(Connection error: ${detail})` : '(Connection error — please try again)'
      setMessages(prev => [...prev, { role: 'assistant', content }])
    }
    setLoading(false)
  }

  async function reviewMistakes() {
    stopSpeaking()

    const studentMessages = messages
      .filter(m => m.role === 'user')
      .map(m => m.content)

    // Only analyse what's new since the last review, so re-reviewing
    // doesn't re-score (and re-reward) the same messages again.
    const newMessages = studentMessages.slice(reviewedCount)
    if (newMessages.length === 0) return

    setAnalyzing(true)
    try {
      const result = await analyzeConversation(newMessages, profile?.level || 'A1', lang)
      const xp = calculateConversationXP(result.fluency_score || 70)
      const awardResult = await awardXP(profile.id, xp, 'conversation', {
        fluency_score: result.fluency_score,
        corrections: result,
      }, lang, scenario.id)
      await refreshProfile()
      setXpEarned(xp)
      setAnalysis(result)
      setReviewedCount(studentMessages.length)
      if (awardResult?.leveledUp) setLevelUp(awardResult.newLevel)
      if (result.new_words?.length) saveVocabulary(result.new_words)
    } catch (err) {
      console.error('reviewMistakes failed', err)
    }
    setAnalyzing(false)
  }

  function continueConversation() {
    setAnalysis(null)
    setXpEarned(0)
  }

  if (warmup) {
    return <VocabWarmup scenario={warmup} words={warmupWords} loading={warmupLoading} onDone={finishWarmup} />
  }

  if (pendingMode) {
    const s = pendingMode
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-xl p-8 w-full max-w-md text-center space-y-6">
          <div className="text-5xl">{s.icon}</div>
          <div>
            <h2 className="text-xl font-bold text-gray-900">{s.title}</h2>
            <p className="text-gray-500 text-sm mt-1">{s.description}</p>
          </div>
          <div>
            <p className="font-semibold text-gray-700 mb-4">Correction mode:</p>
            <div className="grid grid-cols-1 gap-3">
              <button
                onClick={() => confirmStart(s, false)}
                className="border-2 border-gray-200 hover:border-indigo-400 rounded-xl p-4 text-left transition-all hover:bg-indigo-50"
              >
                <div className="font-bold text-gray-800">📊 Summary at the end</div>
                <div className="text-sm text-gray-500 mt-0.5">Full correction report after the conversation (recommended)</div>
              </button>
              <button
                onClick={() => confirmStart(s, true)}
                className="border-2 border-gray-200 hover:border-amber-400 rounded-xl p-4 text-left transition-all hover:bg-amber-50"
              >
                <div className="font-bold text-gray-800">⚡ Real-time hints</div>
                <div className="text-sm text-gray-500 mt-0.5">See corrections instantly after each message + summary at the end</div>
              </button>
            </div>
          </div>
          <button onClick={() => setPendingMode(false)} className="text-sm text-gray-400 hover:text-gray-600">
            ← Back
          </button>
        </div>
      </div>
    )
  }

  if (!scenario) {
    const general = availableScenarios.filter(s => !s.category)
    const asClient = availableScenarios.filter(s => s.category === 'office-client')
    const asProvider = availableScenarios.filter(s => s.category === 'office-provider')

    const ScenarioCard = (s) => {
      const locked = isScenarioLocked(s.id)
      return (
        <button
          key={s.id}
          onClick={() => startScenario(s)}
          disabled={locked}
          className={`rounded-2xl p-5 text-left transition-all group border-2 ${
            locked
              ? 'bg-white/5 border-white/5 opacity-50 cursor-not-allowed'
              : 'bg-white hover:bg-indigo-50 border-gray-100 hover:border-indigo-200'
          }`}
        >
          <div className="text-3xl mb-2">{locked ? '🔒' : s.icon}</div>
          <h3 className={`font-bold ${locked ? 'text-indigo-200' : 'text-gray-900 group-hover:text-indigo-700'}`}>{s.title}</h3>
          <p className={`text-sm mt-0.5 ${locked ? 'text-indigo-300/60' : 'text-gray-500'}`}>{s.description}</p>
          <span className={`inline-block mt-2 text-xs font-semibold px-2 py-0.5 rounded-full ${locked ? 'bg-white/10 text-indigo-200' : 'bg-indigo-50 text-indigo-600'}`}>
            {locked ? "Bloquejat — segueix el camí" : `Level ${s.level}`}
          </span>
        </button>
      )
    }

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-white">🎙️ Choose a Scenario</h1>
          <p className="text-indigo-200">Pick a situation to practice. The AI will play the other role.</p>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'general', label: '🌍 General' },
            { key: 'empresa', label: '🏢 Empresa' },
            { key: 'travel',  label: '✈️ Travel' },
          ].map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`px-5 py-2 rounded-xl font-semibold text-sm transition-colors ${
                tab === t.key ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}>
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'general' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{general.map(ScenarioCard)}</div>
        )}

        {tab === 'travel' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {availableScenarios.filter(s => s.category === 'travel').map(ScenarioCard)}
          </div>
        )}

        {tab === 'empresa' && (
          <div className="space-y-6">
            {asClient.length > 0 && (
              <div>
                <h2 className="text-sm font-semibold text-blue-500 uppercase tracking-wider mb-3">🧑‍💼 As Client</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{asClient.map(ScenarioCard)}</div>
              </div>
            )}
            {asProvider.length > 0 && (
              <div>
                <h2 className="text-sm font-semibold text-emerald-600 uppercase tracking-wider mb-3">🏭 As Provider</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{asProvider.map(ScenarioCard)}</div>
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  function highlightErrors(text, correction) {
    if (!correction?.has_error || !correction.original) return text
    const idx = text.toLowerCase().indexOf(correction.original.toLowerCase())
    if (idx === -1) return text
    return (
      <>
        {text.slice(0, idx)}
        <span style={{ textDecoration: 'underline', textDecorationColor: '#fca5a5', textDecorationThickness: '2px', textUnderlineOffset: '3px' }}>
          {text.slice(idx, idx + correction.original.length)}
        </span>
        {text.slice(idx + correction.original.length)}
      </>
    )
  }

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)]">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <span className="text-2xl">{scenario.icon}</span>
          <div>
            <h2 className="font-bold text-white">{scenario.title}</h2>
            <p className="text-xs text-indigo-300">Level {scenario.level}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={getHelp}
            disabled={helpLoading || loading}
            className="bg-amber-50 hover:bg-amber-100 text-amber-700 font-semibold px-4 py-2 rounded-xl text-sm transition-colors disabled:opacity-50"
          >
            {helpLoading ? '🆘 …' : '🆘 Ajuda’m'}
          </button>
          <button
            onClick={reviewMistakes}
            disabled={analyzing}
            className="bg-violet-50 hover:bg-violet-100 text-violet-700 font-semibold px-4 py-2 rounded-xl text-sm transition-colors disabled:opacity-50"
          >
            📊 Revisa els errors
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-3 mb-4">
        {messages.map((m, i) => (
          <div key={i} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div className={`max-w-xs sm:max-w-md rounded-2xl px-4 py-3 text-sm ${
              m.role === 'user'
                ? 'bg-indigo-600 text-white rounded-br-sm'
                : 'bg-white text-gray-900 border border-gray-100 rounded-bl-sm shadow-sm'
            }`}>
              {m.role === 'assistant'
                ? <TranslatableMessage text={m.content} lang={lang} />
                : highlightErrors(m.content, m.correction)}
            </div>
            {m.role === 'assistant' && (
              <div className="mt-1 flex items-center gap-1.5">
                <button
                  onClick={() => speak(m.content)}
                  className="text-gray-300 hover:text-indigo-400 transition-colors text-xs flex items-center gap-1 px-1"
                  title="Tornar a escoltar"
                >
                  🔊 <span className="text-[11px]">Replay</span>
                </button>
                <NewBadge featureKey="replay_button" />
              </div>
            )}
            {m.correction?.has_error && (
              <div className="mt-1 max-w-xs sm:max-w-md bg-white border border-gray-100 rounded-xl overflow-hidden shadow-sm">
                <div className="flex flex-col px-3 py-2 gap-1 text-xs">
                  <NewBadge featureKey="correction_display" />
                  <div className="flex items-baseline gap-1 flex-wrap">
                    <span className="text-red-400 italic">{m.correction.original}</span>
                    <span className="text-gray-300 mx-1">→</span>
                    <span className="text-green-600 font-medium">{m.correction.correction}</span>
                    <span className="text-gray-400 ml-2">{m.correction.tip}</span>
                  </div>
                  {m.correction.natural && (
                    <div className="text-indigo-400 italic">💬 "{m.correction.natural}"</div>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="bg-white border border-gray-100 rounded-2xl px-4 py-3 text-gray-400 text-sm shadow-sm">
              typing…
            </div>
          </div>
        )}
        {analyzing && (
          <div className="text-center py-8">
            <div className="text-4xl animate-bounce mb-2">📊</div>
            <p className="text-indigo-200">Analysing your conversation…</p>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Help: suggested next reply, to read aloud */}
      {helpSuggestion && (
        <div className="mb-3 bg-amber-50 border-2 border-amber-200 rounded-xl p-3 flex items-start gap-2">
          <span className="text-lg">🆘</span>
          <div className="flex-1">
            <button
              onClick={() => speak(helpSuggestion.suggestion)}
              className="font-semibold text-amber-900 text-left hover:text-amber-700"
            >
              {helpSuggestion.suggestion} 🔊
            </button>
            {helpSuggestion.translation_ca && (
              <p className="text-xs text-amber-600 italic mt-0.5">{helpSuggestion.translation_ca}</p>
            )}
          </div>
          <button onClick={() => setHelpSuggestion(null)} className="text-amber-400 hover:text-amber-600 text-lg leading-none">✕</button>
        </div>
      )}

      {/* Input */}
      <SpeechInput onSubmit={handleUserMessage} disabled={loading} languageName={info.nativeName} />

      {/* Correction panel */}
      {analysis && (
        <CorrectionPanel
          analysis={analysis}
          xpEarned={xpEarned}
          onClose={() => navigate('/dashboard')}
          onContinue={continueConversation}
        />
      )}

      {levelUp && <LevelUpModal level={levelUp} onClose={() => setLevelUp(null)} />}
    </div>
  )
}
