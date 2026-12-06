import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import FriendChat from '../components/chat/FriendChat'
import './FriendsScreen.css'

async function fetchFriendData() {
  const { data: authData, error: authError } = await supabase.auth.getUser()
  if (authError || !authData.user) {
    return {
      error: authError || new Error('Please sign in again to view friends.'),
    }
  }

  const [pidResult, friendsResult, profileResult] = await Promise.all([
    supabase.rpc('get_my_pid'),
    supabase.rpc('list_my_friends'),
    supabase
      .from('profiles')
      .select('racer_name')
      .eq('user_id', authData.user.id)
      .single(),
  ])
  return {
    pid: pidResult.data,
    friends: friendsResult.data || [],
    userId: authData.user.id,
    userName: profileResult.data?.racer_name || 'Racer',
    error: pidResult.error || friendsResult.error || profileResult.error,
  }
}

function FriendsScreen({ onBack }) {
  const [pid, setPid] = useState('')
  const [currentUserId, setCurrentUserId] = useState('')
  const [currentUserName, setCurrentUserName] = useState('Racer')
  const [friends, setFriends] = useState([])
  const [selectedChatFriend, setSelectedChatFriend] = useState(null)
  const [requestedPid, setRequestedPid] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const loadFriends = useCallback(async () => {
    setIsLoading(true)
    const result = await fetchFriendData()
    if (result.error) {
      setError(result.error.message || 'Could not load friends.')
      setIsLoading(false)
      return
    }

    setPid(result.pid)
    setCurrentUserId(result.userId)
    setCurrentUserName(result.userName)
    setFriends(result.friends)
    setError('')
    setIsLoading(false)
  }, [])

  useEffect(() => {
    let active = true
    fetchFriendData().then((result) => {
      if (!active) return
      if (result.error) {
        setError(result.error.message || 'Could not load friends.')
      } else {
        setPid(result.pid)
        setCurrentUserId(result.userId)
        setCurrentUserName(result.userName)
        setFriends(result.friends)
      }
      setIsLoading(false)
    }).catch((loadError) => {
      if (!active) return
      setError(`Could not load friends: ${loadError.message}`)
      setIsLoading(false)
    })

    return () => {
      active = false
    }
  }, [])

  async function copyPid() {
    try {
      await navigator.clipboard.writeText(pid)
      setNotice('Friend code copied.')
      setError('')
    } catch (copyError) {
      setError(`Could not copy friend code: ${copyError.message}`)
    }
  }

  async function addFriend(event) {
    event.preventDefault()
    const cleanPid = requestedPid.trim().toUpperCase()
    if (!/^[A-HJ-NP-Z2-9]{5}$/.test(cleanPid)) {
      setError('Enter a valid five-character friend code (letters A-H, J-N, P-Z and numbers 2-9).')
      return
    }

    setIsSubmitting(true)
    setError('')
    setNotice('')
    const { data, error: requestError } = await supabase.rpc('send_friend_request', {
      requested_pid: cleanPid,
    })
    setIsSubmitting(false)

    if (requestError) {
      setError(requestError.message)
      return
    }

    setNotice(data === 'accepted'
      ? 'You are now friends.'
      : 'Friend request sent.')
    setRequestedPid('')
    await loadFriends()
  }

  async function respondToRequest(friendPid, accept) {
    setIsSubmitting(true)
    setError('')
    const { error: requestError } = await supabase.rpc('respond_to_friend_request', {
      requester_pid: friendPid,
      accept_request: accept,
    })
    setIsSubmitting(false)
    if (requestError) {
      setError(requestError.message)
      return
    }

    setNotice(accept ? 'Friend request accepted.' : 'Friend request declined.')
    await loadFriends()
  }

  async function removeFriend(friendPid) {
    setIsSubmitting(true)
    setError('')
    const { error: requestError } = await supabase.rpc('remove_friend', {
      requested_pid: friendPid,
    })
    setIsSubmitting(false)
    if (requestError) {
      setError(requestError.message)
      return
    }

    setNotice('Friend removed.')
    await loadFriends()
  }

  const incomingRequests = friends.filter((friend) => friend.request_direction === 'incoming')
  const outgoingRequests = friends.filter((friend) => friend.request_direction === 'outgoing')
  const acceptedFriends = friends.filter((friend) => friend.request_direction === 'friend')

  return (
    <main className="friends-screen">
      <section className="friends-panel">
        <header className="friends-header">
          <div>
            <p className="friends-kicker">RACER NETWORK</p>
            <h1>Friends</h1>
            <p>Share your five-character friend code or use one to add another racer.</p>
          </div>
          <div className="friends-header-actions">
            <button type="button" className="friends-back-button" onClick={loadFriends} disabled={isLoading}>
              Refresh
            </button>
            <button type="button" className="friends-back-button" onClick={onBack}>
              Back
            </button>
          </div>
        </header>

        <section className="friends-pid-card" aria-label="Your friend code">
          <div>
            <span>Your friend code</span>
            <strong>{isLoading ? 'Loading…' : pid || 'Unavailable'}</strong>
          </div>
          <button type="button" onClick={copyPid} disabled={!pid}>
            Copy code
          </button>
        </section>

        <form className="friends-add-form" onSubmit={addFriend}>
          <label htmlFor="friend-pid">Add a friend by code</label>
          <div>
            <input
              id="friend-pid"
              autoComplete="off"
              maxLength={5}
              minLength={5}
              pattern="[A-HJ-NP-Z2-9]{5}"
              placeholder="ABC23"
              value={requestedPid}
              onChange={(event) => setRequestedPid(event.target.value.toUpperCase())}
            />
            <button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Sending…' : 'Add friend'}
            </button>
          </div>
        </form>

        {error && <p className="friends-message is-error" role="alert">{error}</p>}
        {notice && <p className="friends-message" role="status">{notice}</p>}

        {isLoading ? (
          <p className="friends-empty">Loading friends…</p>
        ) : (
          <>
            <FriendSection title="Friend requests" empty="No incoming requests." friends={incomingRequests}>
              {(friend) => (
                <div className="friends-actions">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => respondToRequest(friend.friend_pid, true)}
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    className="is-secondary"
                    disabled={isSubmitting}
                    onClick={() => respondToRequest(friend.friend_pid, false)}
                  >
                    Decline
                  </button>
                </div>
              )}
            </FriendSection>

            <FriendSection title="Sent requests" empty="No outgoing requests." friends={outgoingRequests}>
              {() => <span className="friends-status">Pending</span>}
            </FriendSection>

            <FriendSection title="Your friends" empty="Add players by friend code or from a multiplayer lobby." friends={acceptedFriends}>
              {(friend) => (
                <div className="friends-actions">
                  <button
                    type="button"
                    onClick={() => setSelectedChatFriend({
                      user_id: friend.friend_user_id,
                      name: friend.friend_name,
                    })}
                  >
                    Message
                  </button>
                  <button
                    type="button"
                    className="is-secondary"
                    disabled={isSubmitting}
                    onClick={() => removeFriend(friend.friend_pid)}
                  >
                    Remove
                  </button>
                </div>
              )}
            </FriendSection>
          </>
        )}

        {selectedChatFriend && currentUserId && (
          <FriendChat
            currentUserId={currentUserId}
            currentUserName={currentUserName}
            friend={selectedChatFriend}
            onClose={() => setSelectedChatFriend(null)}
          />
        )}
      </section>
    </main>
  )
}

function FriendSection({ title, empty, friends, children }) {
  return (
    <section className="friends-section">
      <h2>{title} <span>{friends.length}</span></h2>
      {friends.length === 0 ? (
        <p className="friends-empty">{empty}</p>
      ) : (
        <ul className="friends-list">
          {friends.map((friend) => (
            <li key={friend.friend_pid}>
              <div>
                <strong>{friend.friend_name}</strong>
                <span>{friend.friend_pid}</span>
              </div>
              {children(friend)}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default FriendsScreen
