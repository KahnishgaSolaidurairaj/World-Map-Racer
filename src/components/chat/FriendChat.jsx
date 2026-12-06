import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { loadDirectMessages, saveDirectMessages } from '../../data/directMessageStorage'
import './Chat.css'

const MAX_MESSAGE_LENGTH = 500

function directMessageTopic(firstUserId, secondUserId) {
  const [first, second] = [firstUserId, secondUserId].sort()
  return `dm:${first}:${second}`
}

function FriendChat({ currentUserId, currentUserName, friend, onClose }) {
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [storageError, setStorageError] = useState('')
  const [connectionStatus, setConnectionStatus] = useState('Connecting…')
  const [isSending, setIsSending] = useState(false)
  const bottomRef = useRef(null)
  const messagesRef = useRef([])
  const channelRef = useRef(null)

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => loadDirectMessages(currentUserId, friend.user_id))
      .then((savedMessages) => {
        if (active) {
          const savedIds = new Set(savedMessages.map((message) => message.id))
          const mergedMessages = [
            ...savedMessages,
            ...messagesRef.current.filter((message) => !savedIds.has(message.id)),
          ].slice(-500)
          messagesRef.current = mergedMessages
          setMessages(mergedMessages)
        }
      })
      .catch((loadError) => {
        if (active) setStorageError(`Could not load local chat history: ${loadError.message}`)
      })

    const channel = supabase.channel(
      directMessageTopic(currentUserId, friend.user_id),
      { config: { private: true, broadcast: { self: false } } }
    )
    channelRef.current = channel

    channel
      .on('broadcast', { event: 'direct-message' }, ({ payload }) => {
        if (
          !active ||
          payload?.senderId !== friend.user_id ||
          typeof payload.id !== 'string' ||
          typeof payload.text !== 'string' ||
          payload.text.length > MAX_MESSAGE_LENGTH ||
          typeof payload.senderName !== 'string' ||
          payload.senderName.length > 64 ||
          !Number.isFinite(payload.sentAt) ||
          !Number.isFinite(new Date(payload.sentAt).getTime())
        ) return

        const nextMessages = [...messagesRef.current, payload].slice(-500)
        messagesRef.current = nextMessages
        setMessages(nextMessages)
        try {
          saveDirectMessages(currentUserId, friend.user_id, nextMessages)
        } catch (storageError) {
          setStorageError(`Could not save chat history on this device: ${storageError.message}`)
        }
      })
      .subscribe((status) => {
        if (!active) return
        if (status === 'SUBSCRIBED') {
          setConnectionStatus('Online')
          setError('')
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setConnectionStatus('Offline')
          setError('Could not connect to this private chat. Check your connection and try again.')
        } else if (status === 'CLOSED') {
          setConnectionStatus('Offline')
        }
      })

    return () => {
      active = false
      channelRef.current = null
      supabase.removeChannel(channel)
    }
  }, [currentUserId, friend.user_id])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  async function sendMessage(event) {
    event.preventDefault()
    const cleanText = text.trim()
    if (!cleanText || cleanText.length > MAX_MESSAGE_LENGTH || isSending) return

    const message = {
      id: crypto.randomUUID(),
      senderId: currentUserId,
      senderName: currentUserName,
      text: cleanText,
      sentAt: Date.now(),
    }
    const nextMessages = [...messages, message].slice(-500)

    try {
      saveDirectMessages(currentUserId, friend.user_id, nextMessages)
    } catch (storageError) {
      setStorageError(`Could not save chat history on this device: ${storageError.message}`)
      return
    }

    messagesRef.current = nextMessages
    setMessages(nextMessages)
    setText('')
    setIsSending(true)
    try {
      const status = await channelRef.current?.send({
        type: 'broadcast',
        event: 'direct-message',
        payload: message,
      })
      if (status !== 'ok') {
        setError(`Message saved locally but could not be delivered (${status || 'chat disconnected'}).`)
      } else {
        setError('')
      }
    } catch (sendError) {
      setError(`Message saved locally but could not be delivered: ${sendError.message}`)
    } finally {
      setIsSending(false)
    }
  }

  return (
    <section className="chat-panel" aria-label={`Chat with ${friend.name}`}>
      <header className="chat-header">
        <div>
          <strong>{friend.name}</strong>
          <span>{connectionStatus} · saved only on this device</span>
        </div>
        <button type="button" onClick={onClose}>Close</button>
      </header>

      <div className="chat-messages" aria-live="polite">
        {messages.length === 0 ? (
          <p className="chat-empty">No messages yet. Say hello!</p>
        ) : messages.map((message) => (
          <article
            className={`chat-message ${message.senderId === currentUserId ? 'is-mine' : ''}`}
            key={message.id}
          >
            <div>
              <strong>{message.senderId === currentUserId ? 'You' : message.senderName || friend.name}</strong>
              <time dateTime={new Date(message.sentAt).toISOString()}>
                {new Date(message.sentAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
              </time>
            </div>
            <p>{message.text}</p>
          </article>
        ))}
        <div ref={bottomRef} />
      </div>

      {error && <p className="chat-error" role="alert">{error}</p>}
      {storageError && <p className="chat-error" role="alert">{storageError}</p>}

      <form className="chat-compose" onSubmit={sendMessage}>
        <label className="visually-hidden" htmlFor="friend-chat-message">Message</label>
        <input
          id="friend-chat-message"
          maxLength={MAX_MESSAGE_LENGTH}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Write a message…"
        />
        <button type="submit" disabled={!text.trim() || isSending}>
          Send
        </button>
      </form>
      <p className="chat-character-count">{text.length}/{MAX_MESSAGE_LENGTH}</p>
    </section>
  )
}

export default FriendChat
