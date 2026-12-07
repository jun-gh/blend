import React, { useState, useRef, useEffect, useCallback } from 'react'
import ReactMarkdown from 'react-markdown'
import { hasNoContextNotice } from '../hooks/useChat.js'

function SourceCard({ source }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden text-xs shadow-sm dark:shadow-none">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-3 py-2 bg-gray-100 hover:bg-gray-200/70 dark:bg-gray-800 dark:hover:bg-gray-700 text-left text-gray-700 dark:text-gray-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <span className="font-medium truncate">{source.document_title}</span>
        <span className="ml-2 text-gray-500 shrink-0">
          score {source.score.toFixed(3)} {open ? '▲' : '▼'}
        </span>
      </button>
      {open && (
        <div className="px-3 py-2 bg-gray-50 dark:bg-gray-900 text-gray-600 dark:text-gray-400 font-mono leading-relaxed border-t border-gray-200 dark:border-gray-700">
          {source.content}
        </div>
      )}
    </div>
  )
}

function Message({ msg, compact = false }) {
  const isUser = msg.role === 'user'
  return (
    <div className={`flex gap-2 sm:gap-3 animate-slide-up ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && (
        <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-brand-600 flex items-center justify-center text-[10px] sm:text-xs font-bold text-white shrink-0 mt-0.5 shadow-sm">
          B
        </div>
      )}
      <div className={`${compact ? 'max-w-[85%]' : `max-w-[85%] sm:max-w-2xl ${isUser ? 'sm:max-w-lg' : ''}`}`}>
        <div
          className={`${compact ? 'px-3 py-2 text-xs' : 'px-3.5 py-2.5 sm:px-4 sm:py-3 text-xs sm:text-sm'} rounded-2xl leading-relaxed ${
            isUser
              ? 'bg-brand-600 text-white rounded-br-sm shadow-sm'
              : 'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-bl-sm border border-gray-200 dark:border-transparent shadow-sm'
          }`}
        >
          {isUser ? (
            msg.content
          ) : (
            <>
              {msg.content ? (
                <div className="relative">
                  <ReactMarkdown
                    className={`prose dark:prose-invert ${compact ? 'prose-xs' : 'prose-xs sm:prose-sm'} max-w-none text-gray-800 dark:text-gray-100`}
                  >
                    {msg.content}
                  </ReactMarkdown>
                  {msg.streaming && (
                    <span className="inline-block w-1.5 h-3.5 ml-1 bg-brand-500 dark:bg-brand-400 animate-pulse align-middle" />
                  )}
                </div>
              ) : (
                <div className="flex gap-1 items-center h-4 py-1">
                  {[0, 1, 2].map(i => (
                    <span
                      key={i}
                      className="block w-1.5 h-1.5 rounded-full bg-brand-500 dark:bg-brand-400 animate-pulse-slow"
                      style={{ animationDelay: `${i * 200}ms` }}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
        {msg.sources && msg.sources.length > 0 && !hasNoContextNotice(msg.content) && (
          <div className="mt-2 space-y-1 animate-fade-in">
            <p className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400 px-1 font-medium flex items-center justify-between">
              <span>Sources</span>
              {msg.streaming && (
                <span className="text-[10px] text-brand-600 dark:text-brand-400 font-normal animate-pulse">
                  ⚡ Generating answer…
                </span>
              )}
            </p>
            {msg.sources.map(s => (
              <SourceCard key={s.chunk_id} source={s} />
            ))}
          </div>
        )}
        {msg.meta && (
          <p className="text-[10px] sm:text-xs text-gray-500 dark:text-gray-400 mt-1.5 px-1 flex items-center gap-1.5 flex-wrap">
            {msg.meta.model_name && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border border-gray-200 dark:border-gray-700/60 font-mono text-[9px] sm:text-[10px]">
                {msg.meta.model_name}
              </span>
            )}
            <span>
              retrieval {msg.meta.retrieval_ms}ms
              {typeof msg.meta.generation_ms === 'number'
                ? ` · generation ${msg.meta.generation_ms}ms`
                : msg.streaming
                ? ' · streaming…'
                : ''}
            </span>
          </p>
        )}
      </div>
      {isUser && (
        <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200 flex items-center justify-center text-[10px] sm:text-xs shrink-0 mt-0.5 shadow-sm">
          👤
        </div>
      )}
    </div>
  )
}

function TypingIndicator() {
  return (
    <div className="flex gap-2 sm:gap-3 justify-start animate-fade-in">
      <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-brand-600 flex items-center justify-center text-[10px] sm:text-xs font-bold text-white shrink-0 shadow-sm">
        B
      </div>
      <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-2xl rounded-bl-sm bg-white dark:bg-gray-800 border border-gray-200 dark:border-transparent shadow-sm">
        <div className="flex gap-1 items-center h-4">
          {[0, 1, 2].map(i => (
            <span
              key={i}
              className="block w-1.5 h-1.5 rounded-full bg-brand-500 dark:bg-brand-400 animate-pulse-slow"
              style={{ animationDelay: `${i * 200}ms` }}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

export default function ChatView({
  chat,
  variant = 'page',
  titleId,
  onSwitchToFloating,
  onSwitchToPage,
  onCloseFloating,
}) {
  const isFloating = variant === 'floating'
  const { messages, input, setInput, loading, error, setError, sendMessage, activeModel } = chat
  const scrollerRef = useRef(null)
  const inputRef = useRef(null)

  const scrollToBottom = useCallback(() => {
    if (scrollerRef.current) {
      scrollerRef.current.scrollTop = scrollerRef.current.scrollHeight
    }
  }, [])

  useEffect(() => {
    scrollToBottom()
  }, [messages, loading, scrollToBottom])

  const handleSend = useCallback(
    async (overrideText = null) => {
      await sendMessage(overrideText)
      inputRef.current?.focus()
    },
    [sendMessage]
  )

  const handleKey = e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <div className="flex flex-col h-full overflow-hidden bg-transparent">
      {/* Header */}
      <header
        className={`${
          isFloating ? 'px-3.5 py-2.5' : 'px-4 sm:px-6 py-2.5 sm:py-3'
        } border-b border-gray-200 dark:border-gray-800 bg-white/90 dark:bg-gray-900/90 backdrop-blur-sm flex items-center justify-between gap-2 shrink-0`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {isFloating && (
            <span className="w-6 h-6 rounded-lg bg-brand-600 text-white flex items-center justify-center text-xs font-bold shrink-0 shadow-sm">
              B
            </span>
          )}
          <div className="min-w-0">
            {isFloating ? (
              <h2
                id={titleId}
                className="font-semibold text-sm text-gray-900 dark:text-gray-100 truncate leading-tight"
              >
                Blend Assistant
              </h2>
            ) : (
              <h1 className="font-semibold text-sm sm:text-base text-gray-800 dark:text-gray-200">
                Chat
              </h1>
            )}
            {isFloating && activeModel?.name && (
              <p className="text-[10px] text-gray-500 dark:text-gray-400 truncate leading-tight">
                {activeModel.name}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isFloating ? (
            <>
              {onSwitchToPage && (
                <button
                  type="button"
                  onClick={onSwitchToPage}
                  title="Expand to full-page chat"
                  aria-label="Expand to full-page chat"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-gray-600 hover:text-brand-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-brand-400 dark:hover:bg-gray-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4"
                    />
                  </svg>
                  <span className="hidden sm:inline">Full Page</span>
                </button>
              )}
              {onCloseFloating && (
                <button
                  type="button"
                  onClick={onCloseFloating}
                  title="Minimize floating chat"
                  aria-label="Minimize floating chat"
                  className="p-1.5 rounded-lg text-gray-500 hover:text-gray-800 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-white dark:hover:bg-gray-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </>
          ) : (
            <>
              {onSwitchToFloating && (
                <button
                  type="button"
                  onClick={onSwitchToFloating}
                  title="Switch to floating chat"
                  aria-label="Switch to floating chat"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-gray-700 bg-gray-100 hover:bg-gray-200/80 dark:text-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"
                    />
                  </svg>
                  <span>Float Chat</span>
                </button>
              )}
            </>
          )}
        </div>
      </header>

      {/* Messages */}
      <div
        ref={scrollerRef}
        className={`chat-scroller flex-1 ${
          isFloating ? 'px-3 py-3 space-y-3 overscroll-contain' : 'px-3.5 sm:px-6 py-3.5 sm:py-6 space-y-3 sm:space-y-4'
        } relative bg-gray-50/70 dark:bg-gray-950/70`}
      >
        {messages.map(msg => (
          <Message key={msg.id} msg={msg} compact={isFloating} />
        ))}
        {loading && <TypingIndicator />}
        {/* Scroll-to-bottom FAB (scroll-state aware) */}
        <button
          type="button"
          onClick={scrollToBottom}
          className="scroll-to-bottom sticky bottom-3 float-right mr-1 sm:mr-2 w-8 h-8 rounded-full bg-brand-600 text-white text-xs sm:text-sm shadow-lg hover:bg-brand-500 transition-colors flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          aria-label="Scroll to bottom"
        >
          ↓
        </button>
      </div>

      {/* Input bar */}
      <div
        className={`${
          isFloating ? 'px-3 py-2.5' : 'px-3 sm:px-6 py-2.5 sm:py-4'
        } border-t border-gray-200 dark:border-gray-800 bg-white/95 dark:bg-gray-900/95 backdrop-blur-sm shrink-0`}
      >
        <div className={`${isFloating ? 'w-full' : 'max-w-4xl mx-auto'} space-y-2`}>
          {error && (
            <div
              role="alert"
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-2.5 sm:p-3 rounded-xl border text-xs animate-fade-in ${
                error.isRateLimit
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-600/60 text-amber-900 dark:text-amber-200'
                  : 'bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-700/60 text-red-900 dark:text-red-200'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                <span className="text-sm shrink-0 mt-0.5">
                  {error.isRateLimit ? '⏳' : '⚠️'}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-xs">
                    {error.isRateLimit ? 'AI Model Limit Reached' : 'Unable to Generate Response'}
                  </p>
                  <p className="text-[11px] opacity-90 mt-0.5 leading-relaxed break-words">
                    {error.message}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                {error.queryText && (
                  <button
                    type="button"
                    onClick={() => handleSend(error.queryText)}
                    disabled={loading}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors flex items-center gap-1 shadow-sm ${
                      error.isRateLimit
                        ? 'bg-amber-600 hover:bg-amber-500 text-white'
                        : 'bg-red-600 hover:bg-red-500 text-white'
                    } disabled:opacity-50`}
                  >
                    <span>🔄</span> Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="px-2 py-1 rounded-lg text-xs font-medium bg-white hover:bg-gray-100 text-gray-700 border border-gray-200 dark:bg-gray-800/80 dark:hover:bg-gray-700 dark:text-gray-300 dark:border-gray-700/60 transition-colors shadow-sm"
                  aria-label="Dismiss error"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          <div className="flex gap-2">
            <label htmlFor={isFloating ? 'floating-chat-input' : 'page-chat-input'} className="sr-only">
              Ask anything about your documents
            </label>
            <textarea
              id={isFloating ? 'floating-chat-input' : 'page-chat-input'}
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKey}
              placeholder="Ask anything about your documents…"
              rows={1}
              className={`flex-1 resize-none bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded-xl ${
                isFloating ? 'px-3 py-2 text-xs sm:text-sm' : 'px-3.5 py-2.5 sm:px-4 sm:py-3 text-base sm:text-sm'
              } text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 transition-colors shadow-sm`}
              style={{ minHeight: isFloating ? '40px' : '44px', maxHeight: '120px', overflowY: 'auto' }}
            />
            <button
              type="button"
              onClick={() => handleSend()}
              disabled={!input.trim() || loading}
              className={`${
                isFloating ? 'px-3.5 py-2 min-w-[52px]' : 'px-4 sm:px-5 py-2.5 sm:py-3 min-w-[56px] sm:min-w-[64px]'
              } rounded-xl bg-brand-600 text-white text-xs sm:text-sm font-medium hover:bg-brand-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0 flex items-center justify-center shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500`}
            >
              {loading ? '⏳' : 'Send'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
