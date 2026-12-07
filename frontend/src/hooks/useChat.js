import { useState, useEffect, useCallback } from 'react'
import { getSessionId } from '../utils/session.js'

const API_BASE = import.meta.env.VITE_API_URL || ''

const WELCOME_MESSAGE = {
  role: 'assistant',
  content:
    'Hello! I am **Blend**, your enterprise knowledge base assistant. Upload your documents via the Knowledge Base page, then ask me anything to get accurate, source-cited answers.',
  id: 'welcome',
}

export function hasNoContextNotice(content) {
  if (!content) return false
  const noContextRegex =
    /(?:do(?:es)?\s+not\s+contain|not\s+(?:found|mentioned|stated|discussed|provided)\s+in\s+the\s+(?:provided\s+|context\s+)?document|no\s+information\s+(?:found|provided|available|regarding|about|on)?.*in\s+the\s+(?:provided\s+|context\s+)?document|(?:provided\s+|context\s+)?documents?\s+(?:do(?:es)?\s+not|never)\s+(?:contain|mention|state|provide|have)|cannot\s+(?:find|determine|answer).*based\s+on\s+the\s+(?:provided\s+)?document|could\s+not\s+find\s+any\s+relevant\s+information|insufficient\s+information\s+in\s+the\s+(?:provided\s+)?document|no\s+relevant\s+context\s+found)/i
  return noContextRegex.test(content)
}

export default function useChat(modelInfo) {
  const [activeModel, setActiveModel] = useState(() => modelInfo || { model: '', name: '' })
  const [messages, setMessages] = useState([WELCOME_MESSAGE])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (modelInfo?.name) {
      setActiveModel(modelInfo)
    } else {
      fetch(`${API_BASE}/api/config/model`)
        .then(res => (res.ok ? res.json() : null))
        .then(data => {
          if (data?.model) {
            setActiveModel({ model: data.model, name: data.model_name || data.model })
          }
        })
        .catch(() => {})
    }
  }, [modelInfo])

  useEffect(() => {
    const handleReset = () => {
      setMessages([
        {
          role: 'assistant',
          content: 'Session reset! I am ready to search your new session documents.',
          id: 'welcome-reset',
        },
      ])
      setError(null)
    }
    window.addEventListener('blend-session-reset', handleReset)
    return () => window.removeEventListener('blend-session-reset', handleReset)
  }, [])

  const sendMessage = useCallback(
    async (overrideText = null) => {
      const text = (typeof overrideText === 'string' ? overrideText : input).trim()
      if (!text || loading) return
      if (!overrideText) setInput('')
      setError(null)

      const userMsgId = `user_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
      const assistantMsgId = `assistant_${Date.now() + 1}_${Math.random().toString(36).slice(2, 9)}`

      setMessages(prev => {
        const last = prev[prev.length - 1]
        if (last && last.role === 'user' && last.content === text) {
          return prev
        }
        return [...prev, { role: 'user', content: text, id: userMsgId }]
      })
      setLoading(true)

      try {
        const token = localStorage.getItem('blend_access_token')
        const headers = {
          'Content-Type': 'application/json',
          'X-Session-ID': getSessionId(),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        }
        const res = await fetch(`${API_BASE}/api/query/stream`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ query: text, top_k: 5 }),
        })
        if (res.status === 401) {
          window.dispatchEvent(new Event('blend-unauthorized'))
          throw new Error('Session expired. Please re-enter the site password.')
        }
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}))
          const errorDetail = errData.detail || `API error ${res.status}`
          const err = new Error(errorDetail)
          err.status = res.status
          throw err
        }

        setMessages(prev => [
          ...prev,
          {
            role: 'assistant',
            content: '',
            sources: [],
            meta: null,
            id: assistantMsgId,
            streaming: true,
          },
        ])
        setLoading(false)

        const reader = res.body?.getReader()
        if (!reader) {
          throw new Error('Streaming not supported by browser.')
        }

        const decoder = new TextDecoder()
        let buffer = ''
        let currentEvent = null

        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() ?? ''

          for (const line of lines) {
            const trimmed = line.trim()
            if (!trimmed) {
              currentEvent = null
              continue
            }
            if (trimmed.startsWith('event:')) {
              currentEvent = trimmed.slice(6).trim()
              continue
            }
            if (trimmed.startsWith('data:')) {
              const dataStr = trimmed.slice(5).trim()
              try {
                const data = JSON.parse(dataStr)
                if (currentEvent === 'sources') {
                  setMessages(prev =>
                    prev.map(m =>
                      m.id === assistantMsgId && m.role === 'assistant'
                        ? {
                            ...m,
                            sources: data.sources || [],
                            meta: {
                              retrieval_ms: data.retrieval_ms,
                              model: data.model,
                              model_name: data.model_name || activeModel.name || data.model,
                            },
                          }
                        : m
                    )
                  )
                } else if (currentEvent === 'delta') {
                  setMessages(prev =>
                    prev.map(m =>
                      m.id === assistantMsgId && m.role === 'assistant'
                        ? { ...m, content: m.content + (data.text || '') }
                        : m
                    )
                  )
                } else if (currentEvent === 'done') {
                  setMessages(prev =>
                    prev.map(m => {
                      if (m.id === assistantMsgId && m.role === 'assistant') {
                        const clearSources = data.clear_sources || hasNoContextNotice(m.content)
                        const finalSources = clearSources
                          ? []
                          : data.sources !== undefined
                          ? data.sources
                          : m.sources
                        return {
                          ...m,
                          streaming: false,
                          sources: finalSources,
                          meta: {
                            ...(m.meta || {}),
                            generation_ms: data.generation_ms,
                            total_ms: data.total_ms,
                          },
                        }
                      }
                      return m
                    })
                  )
                } else if (currentEvent === 'error') {
                  throw new Error(data.detail || 'Streaming generation error')
                }
              } catch (jsonErr) {
                if (currentEvent === 'error') throw jsonErr
              }
            }
          }
        }
      } catch (err) {
        setMessages(prev =>
          prev.filter(
            m =>
              !(
                m.id === assistantMsgId &&
                m.role === 'assistant' &&
                !m.content &&
                (!m.sources || m.sources.length === 0)
              )
          )
        )
        const isRateLimit =
          err.status === 429 ||
          /quota|rate limit|resource_exhausted|limit exceeded/i.test(err.message)
        setError({
          message: err.message,
          isRateLimit,
          queryText: text,
        })
      } finally {
        setMessages(prev =>
          prev.map(m =>
            m.id === assistantMsgId && m.role === 'assistant' ? { ...m, streaming: false } : m
          )
        )
        setLoading(false)
      }
    },
    [activeModel.name, input, loading]
  )

  return {
    activeModel,
    messages,
    input,
    setInput,
    loading,
    error,
    setError,
    sendMessage,
  }
}
