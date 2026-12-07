import React from 'react'
import ChatView from './ChatView.jsx'

export default function ChatPage({ chat, onSwitchToFloating }) {
  return (
    <ChatView
      chat={chat}
      variant="page"
      onSwitchToFloating={onSwitchToFloating}
    />
  )
}
