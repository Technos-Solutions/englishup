import { useState, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { LanguageProvider } from './context/LanguageContext'
import { checkVersionOnLoad } from './lib/updateChecker'
import { unlockAudio } from './lib/speech'
import Layout from './components/layout/Layout'
import Login from './components/auth/Login'
import Register from './components/auth/Register'
import Dashboard from './components/dashboard/Dashboard'
import ConversationEngine from './components/conversation/ConversationEngine'
import GamesHub from './components/games/GamesHub'
import ListeningMatch from './components/games/ListeningMatch'
import ShadowingBlitz from './components/games/ShadowingBlitz'
import VerbBlitz from './components/games/VerbBlitz'
import ModalVerbs from './components/games/ModalVerbs'
import Pronouns from './components/games/Pronouns'
import MistakeReview from './components/games/MistakeReview'
import GrammarFocus from './components/grammar/GrammarFocus'
import LearningPath from './components/path/LearningPath'
import Ranking from './components/ranking/Ranking'
import Trophies from './components/prizes/Trophies'

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-4xl animate-bounce">🎓</div>
    </div>
  )
  if (!user) return <Navigate to="/login" replace />
  return <Layout>{children}</Layout>
}

function PublicRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return null
  if (user) return <Navigate to="/dashboard" replace />
  return children
}

export default function App() {
  const [updateReady] = useState(() => checkVersionOnLoad())

  useEffect(() => {
    function unlock() {
      unlockAudio()
      window.removeEventListener('pointerdown', unlock)
    }
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [])

  return (
    <AuthProvider>
      <LanguageProvider>
      {updateReady && (
        <div className="fixed top-0 inset-x-0 z-50 flex items-center justify-between gap-4 bg-indigo-600 px-4 py-2.5 text-white text-sm shadow-lg">
          <span className="font-medium">🚀 Nova versió disponible</span>
          <button
            onClick={() => window.location.reload()}
            className="shrink-0 rounded-lg bg-white/20 hover:bg-white/30 font-semibold px-3 py-1 transition-colors"
          >
            Actualitzar ara
          </button>
        </div>
      )}
      <BrowserRouter>
        <Routes>
          <Route path="/login"    element={<PublicRoute><Login /></PublicRoute>} />
          <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />

          <Route path="/dashboard"          element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="/conversation"       element={<ProtectedRoute><ConversationEngine /></ProtectedRoute>} />
          <Route path="/games"              element={<ProtectedRoute><GamesHub /></ProtectedRoute>} />
          <Route path="/games/listening"    element={<ProtectedRoute><ListeningMatch /></ProtectedRoute>} />
          <Route path="/games/shadowing"    element={<ProtectedRoute><ShadowingBlitz /></ProtectedRoute>} />
          <Route path="/games/verbs"        element={<ProtectedRoute><VerbBlitz /></ProtectedRoute>} />
          <Route path="/games/modals"       element={<ProtectedRoute><ModalVerbs /></ProtectedRoute>} />
          <Route path="/games/pronouns"     element={<ProtectedRoute><Pronouns /></ProtectedRoute>} />
          <Route path="/games/review"       element={<ProtectedRoute><MistakeReview /></ProtectedRoute>} />
          <Route path="/grammar"            element={<ProtectedRoute><GrammarFocus /></ProtectedRoute>} />
          <Route path="/path"               element={<ProtectedRoute><LearningPath /></ProtectedRoute>} />
          <Route path="/ranking"            element={<ProtectedRoute><Ranking /></ProtectedRoute>} />
          <Route path="/trophies"           element={<ProtectedRoute><Trophies /></ProtectedRoute>} />

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
      </LanguageProvider>
    </AuthProvider>
  )
}
