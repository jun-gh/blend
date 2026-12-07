import React, { useState, useEffect, useCallback, useId } from 'react'
import { BrowserRouter, Routes, Route, NavLink, useNavigate } from 'react-router-dom'
import ChatPage from './components/ChatPage.jsx'
import DocumentsPage from './components/DocumentsPage.jsx'
import FloatingChat from './components/FloatingChat.jsx'
import LockScreen from './components/LockScreen.jsx'
import ThemeToggle from './components/ThemeToggle.jsx'
import useChat from './hooks/useChat.js'

const API_BASE = import.meta.env.VITE_API_URL || ''
const CHAT_MODE_STORAGE_KEY = 'blend_chat_mode'

function getInitialChatMode() {
  try {
    const saved = localStorage.getItem(CHAT_MODE_STORAGE_KEY)
    if (saved === 'page' || saved === 'floating') return saved
  } catch {
    // Ignore storage access errors
  }
  return 'floating'
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  )
}

function AppShell() {
  const navigate = useNavigate()
  const [token, setToken] = useState(() => localStorage.getItem('blend_access_token') || '')
  const [authRequired, setAuthRequired] = useState(false)
  const [checkingAuth, setCheckingAuth] = useState(true)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [modelInfo, setModelInfo] = useState({ model: '', name: '' })
  const [chatMode, setChatMode] = useState(getInitialChatMode)
  const [floatingOpen, setFloatingOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true
  )
  const switchId = useId()

  // Shared chat state preserved seamlessly across Floating <-> Full-Page mode toggles
  const chat = useChat(modelInfo)

  // Persist preferred chat mode
  useEffect(() => {
    try {
      localStorage.setItem(CHAT_MODE_STORAGE_KEY, chatMode)
    } catch {
      // Ignore storage access errors
    }
  }, [chatMode])

  const handleToggleChatMode = useCallback(
    (useFloating) => {
      const nextMode = useFloating ? 'floating' : 'page'
      setChatMode(nextMode)
      if (nextMode === 'floating') {
        setFloatingOpen(true)
      } else {
        navigate('/')
      }
      setMobileMenuOpen(false)
    },
    [navigate]
  )

  // Check backend auth status & active AI model on mount
  useEffect(() => {
    let isMounted = true
    const checkAuthStatus = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/auth/status`)
        if (res.ok) {
          const data = await res.json()
          if (isMounted) {
            setAuthRequired(Boolean(data.required))
            if (data.model) {
              setModelInfo({ model: data.model, name: data.model_name || data.model })
            }
          }
        }
      } catch {
        if (isMounted && token) setAuthRequired(true)
      } finally {
        if (isMounted) setCheckingAuth(false)
      }
    }
    checkAuthStatus()
    return () => {
      isMounted = false
    }
  }, [token])

  // Global listener for 401 Unauthorized events from any API call
  useEffect(() => {
    const handleUnauthorized = () => {
      localStorage.removeItem('blend_access_token')
      setToken('')
      setAuthRequired(true)
    }

    window.addEventListener('blend-unauthorized', handleUnauthorized)
    return () => {
      window.removeEventListener('blend-unauthorized', handleUnauthorized)
    }
  }, [])

  const handleUnlock = useCallback((newToken) => {
    localStorage.setItem('blend_access_token', newToken)
    setToken(newToken)
  }, [])

  const handleLock = useCallback(() => {
    localStorage.removeItem('blend_access_token')
    setToken('')
    setMobileMenuOpen(false)
  }, [])

  if (checkingAuth) {
    return (
      <div className="min-h-[100dvh] bg-gray-50 dark:bg-gray-950 flex items-center justify-center">
        <div className="flex items-center gap-3 text-brand-600 dark:text-brand-400 text-sm font-medium animate-pulse">
          <span className="w-6 h-6 rounded-md bg-brand-600 text-white flex items-center justify-center text-xs font-bold">
            B
          </span>
          <span>Loading Blend…</span>
        </div>
      </div>
    )
  }

  // If password protection is enabled and user is not unlocked
  if (authRequired && !token) {
    return <LockScreen onUnlock={handleUnlock} />
  }

  const isFloatingMode = chatMode === 'floating'

  return (
      <div className="h-[100dvh] w-full flex flex-col md:flex-row overflow-hidden bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100">
        {/* Mobile Backdrop */}
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden fixed inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm z-40 animate-fade-in"
          />
        )}

        {/* Sidebar (Desktop static + Mobile slide-over) */}
        <aside
          className={`
            fixed md:static inset-y-0 left-0 z-50
            w-64 shrink-0 bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-800 flex flex-col
            transition-transform duration-200 ease-in-out
            ${mobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full md:translate-x-0'}
          `}
        >
          <div className="px-4 py-4 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img src="/favicon.svg" alt="Blend Logo" className="w-8 h-8 rounded-lg shadow-sm shrink-0" />
              <div className="min-w-0">
                <span className="text-xl font-bold tracking-tight text-brand-600 dark:text-brand-400 block leading-tight">Blend</span>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 leading-tight truncate">Knowledge Base Search</p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <ThemeToggle />
              {authRequired && (
                <button
                  type="button"
                  onClick={handleLock}
                  className="text-xs text-gray-400 hover:text-red-500 transition-colors p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center justify-center"
                  title="Lock site"
                  aria-label="Lock site"
                >
                  <span className="text-sm">🔒</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="md:hidden text-gray-400 hover:text-gray-700 dark:hover:text-white p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                aria-label="Close navigation menu"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          <nav className="flex-1 px-2 py-4 space-y-1" aria-label="Main navigation">
            {isFloatingMode ? (
              <>
                <NavLink
                  to="/"
                  end
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-brand-600 text-white'
                        : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100'
                    }`
                  }
                >
                  <span className="text-base">📂</span>
                  <span>Knowledge Base</span>
                </NavLink>
                <button
                  type="button"
                  onClick={() => {
                    setFloatingOpen(prev => !prev)
                    setMobileMenuOpen(false)
                  }}
                  aria-expanded={floatingOpen}
                  className="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="text-base">💬</span>
                    <span>Chat</span>
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300 border border-brand-200/70 dark:border-brand-800/60">
                    {floatingOpen ? 'Open' : 'Hidden'}
                  </span>
                </button>
              </>
            ) : (
              <>
                <NavLink
                  to="/"
                  end
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-brand-600 text-white'
                        : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100'
                    }`
                  }
                >
                  <span className="text-base">💬</span>
                  <span>Chat</span>
                </NavLink>
                <NavLink
                  to="/documents"
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-brand-600 text-white'
                        : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100'
                    }`
                  }
                >
                  <span className="text-base">📂</span>
                  <span>Knowledge Base</span>
                </NavLink>
              </>
            )}
          </nav>

          {/* Chat Mode Toggle (Floating Chat vs Full-Page Chat) */}
          <div className="px-3 py-3 border-t border-gray-200 dark:border-gray-800">
            <label
              htmlFor={switchId}
              className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-100/80 dark:hover:bg-gray-800/60 cursor-pointer select-none transition-colors"
            >
              <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                Floating Chat
              </span>
              <input
                id={switchId}
                type="checkbox"
                role="switch"
                checked={isFloatingMode}
                onChange={e => handleToggleChatMode(e.target.checked)}
                className="chat-mode-switch"
                aria-label="Toggle floating chat mode"
                {...{ switch: '' }}
              />
            </label>
          </div>

          <div className="px-5 py-3 border-t border-gray-200 dark:border-gray-800 text-center">
            <p className="text-[10px] text-gray-400 dark:text-gray-500 leading-normal break-words">
              Powered by{' '}
              <span
                title={modelInfo.model ? `Configured via GEMINI_CHAT_MODEL: ${modelInfo.model}` : undefined}
                className="font-medium text-gray-600 dark:text-gray-400"
              >
                {modelInfo.name || 'Gemini'}
              </span>
            </p>
          </div>
        </aside>

        {/* Content Wrapper */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Mobile Top Navigation Bar */}
          <header className="md:hidden flex items-center justify-between px-4 py-2.5 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 shrink-0">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="p-1.5 -ml-1 text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-white rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                aria-label="Open navigation menu"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <img src="/favicon.svg" alt="Blend Logo" className="w-6 h-6 rounded-md shadow-sm shrink-0" />
              <span className="text-base font-bold tracking-tight text-brand-600 dark:text-brand-400">Blend</span>
            </div>

            <div className="flex items-center gap-2">
              <ThemeToggle />
              {authRequired && (
                <button
                  type="button"
                  onClick={handleLock}
                  className="text-xs text-gray-500 dark:text-gray-400 hover:text-red-500 flex items-center gap-1 px-2 py-1 rounded bg-gray-100 dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700/60"
                  title="Lock site"
                >
                  <span>🔒</span>
                  <span>Lock</span>
                </button>
              )}
            </div>
          </header>

          {/* Main View Area */}
          <main className="flex-1 min-w-0 overflow-hidden">
            <Routes>
              <Route
                path="/"
                element={
                  isFloatingMode ? (
                    <DocumentsPage />
                  ) : (
                    <ChatPage
                      chat={chat}
                      onSwitchToFloating={() => handleToggleChatMode(true)}
                    />
                  )
                }
              />
              <Route path="/documents" element={<DocumentsPage />} />
            </Routes>
          </main>
        </div>

        {/* Floating Chat Overlay (default mode) */}
        {isFloatingMode && (
          <FloatingChat
            chat={chat}
            isOpen={floatingOpen}
            onToggleOpen={() => setFloatingOpen(prev => !prev)}
            onClose={() => setFloatingOpen(false)}
            onSwitchToPage={() => handleToggleChatMode(false)}
          />
        )}
      </div>
  )
}
