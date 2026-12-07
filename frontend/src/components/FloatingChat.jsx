import React, { useEffect, useId, useRef } from 'react'
import ChatView from './ChatView.jsx'

export default function FloatingChat({
  chat,
  isOpen,
  onToggleOpen,
  onClose,
  onSwitchToPage,
}) {
  const dialogRef = useRef(null)
  const titleId = useId()

  // Sync React open state with the native top-layer Popover API
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    try {
      const currentlyOpen = dialog.matches(':popover-open')
      if (isOpen && !currentlyOpen) {
        if (typeof dialog.showPopover === 'function') {
          dialog.showPopover()
        } else {
          dialog.classList.add(':popover-open')
        }
      } else if (!isOpen && currentlyOpen) {
        if (typeof dialog.hidePopover === 'function') {
          dialog.hidePopover()
        } else {
          dialog.classList.remove(':popover-open')
        }
      }
    } catch {
      // Safe guard if popover polyfill is still initializing
      dialog.classList.toggle(':popover-open', isOpen)
    }
  }, [isOpen])

  // Close on Escape when focus is inside the floating dialog
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = e => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  return (
    <>
      {/* Native non-modal top-layer floating chat dialog (page behind stays interactive) */}
      <dialog
        ref={dialogRef}
        popover="manual"
        aria-labelledby={titleId}
        className="floating-chat-dialog fixed inset-auto bottom-20 right-3 sm:right-5 m-0 p-0 w-[min(420px,calc(100vw-1.5rem))] h-[min(600px,calc(100dvh-6.5rem))] rounded-2xl border border-gray-200 dark:border-gray-700/80 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-2xl shadow-black/20 dark:shadow-black/50 overflow-hidden flex-col"
      >
        <ChatView
          chat={chat}
          variant="floating"
          titleId={titleId}
          onSwitchToPage={onSwitchToPage}
          onCloseFloating={onClose}
        />
      </dialog>

      {/* Bottom-right Floating Chat Launcher FAB */}
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Minimize floating chat' : 'Open floating chat'}
        title={isOpen ? 'Minimize chat' : 'Ask Blend'}
        className="fixed bottom-4 right-3 sm:right-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-brand-600 hover:bg-brand-500 active:scale-[0.98] text-white text-sm font-semibold shadow-xl shadow-brand-600/30 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand-500 dark:focus-visible:ring-offset-gray-950"
      >
        {isOpen ? (
          <>
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
            </svg>
            <span className="hidden sm:inline">Minimize</span>
          </>
        ) : (
          <>
            <span className="text-base leading-none" aria-hidden="true">💬</span>
            <span>Ask Blend</span>
          </>
        )}
      </button>
    </>
  )
}
