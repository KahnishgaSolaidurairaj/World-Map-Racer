const MAX_LOCAL_MESSAGES = 500

function storageKey(userId, friendId) {
  const [first, second] = [userId, friendId].sort()
  return `world-map-racer:dm:${first}:${second}`
}

export function loadDirectMessages(userId, friendId) {
  const stored = window.localStorage.getItem(storageKey(userId, friendId))
  if (!stored) return []

  const messages = JSON.parse(stored)
  if (!Array.isArray(messages)) {
    throw new Error('Saved chat history is not in a readable format.')
  }
  return messages.filter((message) =>
    message &&
    typeof message.id === 'string' &&
    typeof message.senderId === 'string' &&
    typeof message.senderName === 'string' &&
    typeof message.text === 'string' &&
    Number.isFinite(message.sentAt)
  ).slice(-MAX_LOCAL_MESSAGES)
}

export function saveDirectMessages(userId, friendId, messages) {
  const key = storageKey(userId, friendId)
  const retainedMessages = messages.slice(-MAX_LOCAL_MESSAGES)
  window.localStorage.setItem(key, JSON.stringify(retainedMessages))
  return retainedMessages
}
