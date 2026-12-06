import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import './Chat.css'

const MAX_MESSAGE_LENGTH = 500

function LobbyChat({ lobbyId, playerName }) {
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [connectionStatus, setConnectionStatus] = useState('Connecting…')
  const [isSending, setIsSending] = useState(false)
  const bottomRef = useRef(null)
  const channelRef = useRef(null)

  useEffect(() => {
    let active = true
    const channel = supabase.channel(`lobby-chat:${lobbyId}`, {
      config: { private: true, broadcast: { self: false } },
    })
    channelRef.current = channel

    channel
      .on('broadcast', { event: 'lobby-message' }, ({ payload }) => {
        if (
          !active ||
          typeof payload?.id !== 'string' ||
          typeof payload?.text !== 'string' ||
          payload.text.length > MAX_MESSAGE_LENGTH ||
          typeof payload.senderName !== 'string' ||
          payload.senderName.length > 64 ||
          !Number.isFinite(payload.sentAt) ||
          !Number.isFinite(new Date(payload.sentAt).getTime())
        ) return
        setMessages((currentMessages) => [...currentMessages, payload].slice(-200))
      })
      .subscribe((status) => {
        if (!active) return
        if (status === 'SUBSCRIBED') {
          setConnectionStatus('Connected')
          setError('')
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setConnectionStatus('Disconnected')
          setError('Could not connect to lobby chat. Check your connection and try again.')
        } else if (status === 'CLOSED') {
          setConnectionStatus('Disconnected')
        }
      })

    return () => {
      active = false
      channelRef.current = null
      supabase.removeChannel(channel)
    }
  }, [lobbyId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  async function sendMessage(event) {
    event.preventDefault()
    const cleanText = text.trim()
    if (!cleanText || cleanText.length > MAX_MESSAGE_LENGTH || isSending) return

    setIsSending(true)
    const message = {
      id: crypto.randomUUID(),
      senderName: playerName,
      text: cleanText,
      sentAt: Date.now(),
    }
    try {
      const status = await channelRef.current?.send({
        type: 'broadcast',
        event: 'lobby-message',
        payload: message,
      })
      if (status !== 'ok') {
        setError(`Message could not be delivered (${status || 'chat disconnected'}).`)
        return
      }
      setMessages((currentMessages) => [...currentMessages, message].slice(-200))
      setText('')
      setError('')
    } catch (sendError) {
      setError(`Message could not be delivered: ${sendError.message}`)
    } finally {
      setIsSending(false)
    }
  }

  return (
    <section className="chat-panel lobby-chat-panel" aria-label="Public lobby chat">
      <header className="chat-header">
        <div>
          <strong>Lobby chat</strong>
          <span>{connectionStatus} · visible to racers in this lobby</span>
        </div>
      </header>

      <div className="chat-messages" aria-live="polite">
        {messages.length === 0 ? (
          <p className="chat-empty">No messages yet. Start the conversation.</p>
        ) : messages.map((message) => (
          <article className="chat-message" key={message.id}>
            <div>
              <strong>{message.senderName || 'Racer'}</strong>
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

      <form className="chat-compose" onSubmit={sendMessage}>
        <label className="visually-hidden" htmlFor="lobby-chat-message">Message to lobby</label>
        <input
          id="lobby-chat-message"
          maxLength={MAX_MESSAGE_LENGTH}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Message everyone in the lobby…"
        />
        <button type="submit" disabled={!text.trim() || isSending}>
          Send
        </button>
      </form>
    </section>
  )
}

export default LobbyChat
