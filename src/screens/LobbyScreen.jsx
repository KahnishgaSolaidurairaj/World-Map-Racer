import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import LobbyChat from '../components/chat/LobbyChat'
import LocationPoll from '../components/lobby/LocationPoll'
import './LobbyScreen.css'

const MAX_PLAYERS = 4

// Colors that players can choose for their multiplayer lobby
const LOBBY_COLORS = [
  { id: 'cyan', label: 'Cyan', hex: '#26DCE0' },
  { id: 'red', label: 'Red', hex: '#F04B55' },
  { id: 'purple', label: 'Purple', hex: '#A477F5' },
  { id: 'green', label: 'Green', hex: '#54D68A' },
  { id: 'orange', label: 'Orange', hex: '#F5A34B' },
  { id: 'blue', label: 'Blue', hex: '#579BFA' },
]

// looking up a color's hex value using its ID.
const LOBBY_COLOR_HEX = Object.fromEntries(
  LOBBY_COLORS.map((color) => [color.id, color.hex])
)

function LobbyScreen({ playerName, onBack, onStart, onFriends, isGuest = false, onCreateAccount }) {
  const [lobbies, setLobbies] = useState([])
  const [lobby, setLobby] = useState(null)
  const [lobbyName, setLobbyName] = useState(`${playerName}'s lobby`)
  const [password, setPassword] = useState('')

  // The color selected when creating a new lobby.
  const [lobbyColor, setLobbyColor] = useState('cyan')

  // Prevents multiple color changes from being submitted simultaneously.
  const [isUpdatingColor, setIsUpdatingColor] = useState(false)

  const [joinPassword, setJoinPassword] = useState('')
  const [selectedLobby, setSelectedLobby] = useState(null)
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [friendActionPid, setFriendActionPid] = useState('')
  // Allows the guest to dismiss the account reminder.
  const [showGuestReminder, setShowGuestReminder] = useState(true)

  const loadLobbies = useCallback(async () => {
    const { data, error: requestError } = await supabase.rpc('list_race_lobbies')
    if (requestError) {
      setError(`Could not load lobbies: ${requestError.message}`)
      setIsLoading(false)
      return
    }

    setLobbies(data || [])
    setError('')
    setIsLoading(false)
  }, [])

  const loadLobby = useCallback(async (lobbyId) => {
    const { data, error: requestError } = await supabase.rpc('get_race_lobby', {
      requested_id: lobbyId,
    })
    if (requestError) {
      setError(`Could not load lobby: ${requestError.message}`)
      return
    }

    // Remember the active lobby if the guest temporarily leaves this screen to upgrade their account.
    if (data?.id && data.status !== 'racing') {
      sessionStorage.setItem('activeRaceLobbyId', data.id)
    }

    if (data.status === 'racing') {
      sessionStorage.removeItem('activeRaceLobbyId')
      onStart(data)
      return
    }
    setLobby(data)
    setError('')
  }, [onStart])

  useEffect(() => {
    if (lobby) {
      return undefined
    }

    const savedLobbyId = sessionStorage.getItem('activeRaceLobbyId')

    const initialLoadId = window.setTimeout(() => {
      if (savedLobbyId) {
        loadLobby(savedLobbyId)
      } else {
        loadLobbies()
      }
    }, 0)
    const intervalId = window.setInterval(loadLobbies, 5000)
    return () => {
      window.clearTimeout(initialLoadId)
      window.clearInterval(intervalId)
    }
  }, [lobby, loadLobbies, loadLobby])

  useEffect(() => {
    if (!lobby?.id) {
      return undefined
    }

    const intervalId = window.setInterval(() => loadLobby(lobby.id), 3000)
    return () => window.clearInterval(intervalId)
  }, [lobby?.id, loadLobby])

  async function createLobby(event) {
    event.preventDefault()
    const name = lobbyName.trim()
    if (!name) {
      setError('Enter a name for your lobby.')
      return
    }

    setIsSubmitting(true)
    setError('')
    const { data, error: requestError } = await supabase.rpc('create_race_lobby', {
      requested_name: name,
      requested_password: password || null,
      requested_color: lobbyColor,
    })
    setIsSubmitting(false)

    if (requestError) {
      setError(`Could not create lobby: ${requestError.message}`)
      return
    }

    setSelectedLobby(null)
    setIsCreateOpen(false)
    setPassword('')
    await loadLobby(data)
  }

  async function joinLobby(event) {
    event.preventDefault()
    if (!selectedLobby) return

    setIsSubmitting(true)
    setError('')
    const { data, error: requestError } = await supabase.rpc('join_race_lobby', {
      requested_id: selectedLobby.id,
      requested_password: joinPassword || null,
    })
    setIsSubmitting(false)

    if (requestError) {
      setError(requestError.message.includes('password')
        ? 'That password is incorrect.'
        : `Could not join lobby: ${requestError.message}`)
      return
    }

    setSelectedLobby(null)
    setJoinPassword('')
    await loadLobby(data)
  }

  async function leaveLobby() {
    if (!lobby) return
    const { error: requestError } = await supabase.rpc('leave_race_lobby', {
      requested_id: lobby.id,
    })
    if (requestError) {
      setError(`Could not leave lobby: ${requestError.message}`)
      return
    }
    sessionStorage.removeItem('activeRaceLobbyId')
    setLobby(null)
    setError('')
  }

  async function startRace() {
    if (!lobby?.is_host) return
    setIsSubmitting(true)
    setError('')
    const { error: requestError } = await supabase.rpc('start_race_lobby', {
      requested_id: lobby.id,
    })
    setIsSubmitting(false)
    if (requestError) {
      setError(`Could not start race: ${requestError.message}`)
      return
    }
    sessionStorage.removeItem('activeRaceLobbyId')
    onStart(lobby)
  }

  // Allowing host to change the color of an existing lobby.
  async function changeLobbyColor(colorId) {
    // Only the host can change the color.
    if (!lobby?.id || !lobby.is_host) return

    // No need to update database if the color is already selected.
    if (lobby.lobby_color === colorId) return

    setIsUpdatingColor(true)
    setError('')

    const { error: requestError } = await supabase.rpc(
      'update_race_lobby_color',
      {
        requested_id: lobby.id,
        requested_color: colorId,
      }
    )

    setIsUpdatingColor(false)

    if (requestError) {
      setError(`Could not change lobby color: ${requestError.message}`)
      return
    }

    // Immediately updating the screen for the host.
    setLobby((currentLobby) => ({
      ...currentLobby,
      lobby_color: colorId,
    }))
  }

  async function addLobbyFriend(player) {
    if (!player.pid || player.is_self) return

    setFriendActionPid(player.pid)
    setError('')
    const requestReceived = player.friend_status === 'request_received'
    const { error: requestError } = await supabase.rpc(
      requestReceived ? 'respond_to_friend_request' : 'send_friend_request',
      requestReceived
        ? { requester_pid: player.pid, accept_request: true }
        : { requested_pid: player.pid }
    )
    setFriendActionPid('')

    if (requestError) {
      setError(`Could not add ${player.name}: ${requestError.message}`)
      return
    }

    await loadLobby(lobby.id)
  }

  if (lobby) {
    return (
      <main className="lobby-screen">
        <section className="lobby-panel lobby-room" 
        style={{
          '--lobby-accent': LOBBY_COLOR_HEX[lobby.lobby_color] || LOBBY_COLOR_HEX.cyan,
        }}
        >
          {/* Guests can opt to create an account at any point. */}
          {isGuest && showGuestReminder && (
            <aside className="guest-account-banner">
              <div>
                <strong>Playing as a guest</strong>

                <p>
                  Create an account to keep your SpeedBucks and progress.
                  You can also do this after your race.
                </p>
              </div>

              <div className="guest-account-actions">
                <button
                  type="button"
                  onClick={onCreateAccount}
                >
                  Create account
                </button>

                <button
                  type="button"
                  onClick={() => setShowGuestReminder(false)}
                >
                  Later
                </button>
              </div>
            </aside>
          )}
          <header className="lobby-header">
            <p className="lobby-kicker">MULTIPLAYER LOBBY</p>
            <h1>{lobby.name}</h1>
            <p className="lobby-subtitle">
              {lobby.is_private ? 'Private lobby' : 'Public lobby'} · Waiting for racers
            </p>
          </header>
          {/* Only the host can customize the lobby color. */}
          {lobby.is_host && (
            <div className="lobby-room-color-settings">
              <span className="lobby-color-label">LOBBY COLOR</span>

              <div className="lobby-color-options" role="group" aria-label="Change lobby color">
                {LOBBY_COLORS.map((color) => (
                  <button
                    key={color.id}
                    type="button"
                    className={`lobby-color-option ${
                      lobby.lobby_color === color.id ? 'is-selected' : ''
                    }`}
                    style={{ '--swatch-color': color.hex }}
                    aria-label={`Change lobby color to ${color.label}`}
                    aria-pressed={lobby.lobby_color === color.id}
                    disabled={isUpdatingColor || lobby.lobby_color === color.id}
                    onClick={() => changeLobbyColor(color.id)}
                  >
                    <span className="lobby-color-swatch" />
                    <span>{color.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="lobby-status">
            <div>
              <span className="lobby-status-label">PLAYERS</span>
              <strong>{lobby.players.length} / {MAX_PLAYERS}</strong>
            </div>
            <span className={`lobby-visibility ${lobby.is_private ? 'is-private' : ''}`}>
              {lobby.is_private ? 'PASSWORD REQUIRED' : 'OPEN TO JOIN'}
            </span>
          </div>

          <div className="lobby-player-list" aria-label="Lobby players">
            {lobby.players.map((player) => (
              <div className="lobby-player" key={player.id}>
                <span className="lobby-player-avatar" aria-hidden="true">
                  {player.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="lobby-player-name">{player.name}</span>
                {player.is_host && <span className="lobby-host-badge">HOST</span>}
                {!player.is_self && (
                  player.friend_status === 'friend' ? (
                    <span className="lobby-host-badge">FRIEND</span>
                  ) : player.friend_status === 'request_sent' ? (
                    <span className="lobby-empty-badge">REQUEST SENT</span>
                  ) : (
                    <button
                      type="button"
                      className="lobby-join-button"
                      disabled={!player.pid || friendActionPid === player.pid}
                      onClick={() => addLobbyFriend(player)}
                    >
                      {friendActionPid === player.pid
                        ? '…'
                        : player.friend_status === 'request_received'
                          ? 'Accept'
                          : 'Add friend'}
                    </button>
                  )
                )}
              </div>
            ))}
            {Array.from({ length: MAX_PLAYERS - lobby.players.length }, (_, index) => (
              <div className="lobby-player lobby-player-empty" key={`open-slot-${index}`}>
                <span className="lobby-player-avatar" aria-hidden="true">+</span>
                <span className="lobby-player-name">Waiting for player</span>
                <span className="lobby-empty-badge">OPEN SLOT</span>
              </div>
            ))}
          </div>

          <p className="lobby-room-note">
            Up to {MAX_PLAYERS} racers can play in a lobby. Only the host can start the race.
          </p>

          <LocationPoll lobbyId={lobby.id} players={lobby.players} playerName={playerName} accent={LOBBY_COLOR_HEX[lobby.lobby_color] || LOBBY_COLOR_HEX.cyan} />

          <LobbyChat lobbyId={lobby.id} playerName={playerName} />

          {error && <p className="lobby-error" role="alert">{error}</p>}
          <div className="lobby-actions">
            <button type="button" className="lobby-secondary-button" onClick={leaveLobby}>
              Leave lobby
            </button>
            <button type="button" className="lobby-secondary-button" onClick={onFriends}>
              Friends
            </button>
            {lobby.is_host && (
              <button
                type="button"
                className="lobby-primary-button"
                disabled={isSubmitting}
                onClick={startRace}
              >
                {isSubmitting ? 'Starting…' : 'Start race'}
              </button>
            )}
          </div>
        </section>
      </main>
    )
  }

  return (
    <main className="lobby-screen">
      <section className="lobby-panel lobby-browser">
        {/* Guests can opt to create an account at any point. */}
        {isGuest && showGuestReminder && (
          <aside className="guest-account-banner">
            <div>
              <strong>Playing as a guest</strong>

              <p>
                Create an account to keep your SpeedBucks and progress.
                You can also do this after your race.
              </p>
            </div>

            <div className="guest-account-actions">
              <button
                type="button"
                onClick={onCreateAccount}
              >
                Create account
              </button>

              <button
                type="button"
                onClick={() => setShowGuestReminder(false)}
              >
                Later
              </button>
            </div>
          </aside>
        )}
        <header className="lobby-header">
          <p className="lobby-kicker">MULTIPLAYER</p>
          <div className="lobby-title-row">
            <h1>Race with friends</h1>
            <button
              type="button"
              className="lobby-primary-button lobby-open-create-button"
              onClick={() => {
                setError('')
                setIsCreateOpen(true)
              }}
            >
              Create lobby
            </button>
          </div>
          <p className="lobby-subtitle">
            Browse available lobbies or create one for up to {MAX_PLAYERS} racers.
          </p>
        </header>

        <section className="lobby-list-section" aria-labelledby="available-lobbies-title">
          <div className="lobby-list-heading">
            <h2 id="available-lobbies-title">Available lobbies</h2>
            <button
              type="button"
              className="lobby-refresh-button"
              disabled={isLoading}
              onClick={loadLobbies}
            >
              {isLoading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>

          {lobbies.length > 0 ? (
            <ul className="lobby-browser-list">
              {lobbies.map((availableLobby) => {
                const isFull = availableLobby.player_count >= MAX_PLAYERS
                return (
                  <li className="lobby-browser-item" key={availableLobby.id} 
                  style={{
                    '--lobby-accent': LOBBY_COLOR_HEX[availableLobby.lobby_color] || LOBBY_COLOR_HEX.cyan,
                  }}
                  >
                    <div className="lobby-browser-info">
                      <strong>{availableLobby.name}</strong>
                      <span>
                        Hosted by {availableLobby.host_name} · {availableLobby.player_count}/{MAX_PLAYERS} players
                      </span>
                    </div>
                    <span className={`lobby-list-privacy ${availableLobby.is_private ? 'is-private' : ''}`}>
                      {availableLobby.is_private ? 'LOCKED' : 'PUBLIC'}
                    </span>
                    <button
                      type="button"
                      className="lobby-join-button"
                      disabled={isFull || isSubmitting}
                      onClick={() => {
                        setSelectedLobby(availableLobby)
                        setJoinPassword('')
                        setError('')
                      }}
                    >
                      {isFull ? 'Full' : 'Join'}
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="lobby-empty-list">
              {isLoading ? 'Loading lobbies…' : 'No lobbies are open right now.'}
            </p>
          )}
          <p className="lobby-field-hint">Lobby list refreshes automatically every 5 seconds.</p>
        </section>

        {selectedLobby && (
          <form className="lobby-join-form" onSubmit={joinLobby}>
            <h2>Join {selectedLobby.name}</h2>
            {selectedLobby.is_private && (
              <label className="lobby-field">
                <span>Lobby password</span>
                <input
                  autoComplete="current-password"
                  onChange={(event) => setJoinPassword(event.target.value)}
                  type="password"
                  value={joinPassword}
                  autoFocus
                />
              </label>
            )}
            <div className="lobby-actions">
              <button
                type="button"
                className="lobby-secondary-button"
                onClick={() => setSelectedLobby(null)}
              >
                Cancel
              </button>
              <button type="submit" className="lobby-primary-button" disabled={isSubmitting}>
                {isSubmitting ? 'Joining…' : 'Join lobby'}
              </button>
            </div>
          </form>
        )}

        {isCreateOpen && (
          <div
            className="lobby-modal-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !isSubmitting) {
                setIsCreateOpen(false)
              }
            }}
          >
            <section
              aria-labelledby="create-lobby-title"
              aria-modal="true"
              className="lobby-modal"
              role="dialog"
            >
              <div className="lobby-modal-heading">
                <h2 id="create-lobby-title">Create a lobby</h2>
                <button
                  type="button"
                  aria-label="Close create lobby dialog"
                  className="lobby-modal-close"
                  disabled={isSubmitting}
                  onClick={() => setIsCreateOpen(false)}
                >
                  ×
                </button>
              </div>
              <form className="lobby-form" onSubmit={createLobby}>
                <label className="lobby-field">
                  <span>Lobby name</span>
                  <input
                    autoComplete="off"
                    maxLength={40}
                    onChange={(event) => setLobbyName(event.target.value)}
                    placeholder={`${playerName}'s lobby`}
                    value={lobbyName}
                  />
                </label>

                <label className="lobby-field">
                  <span>Password <small>OPTIONAL</small></span>
                  <input
                    autoComplete="new-password"
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Leave blank for a public lobby"
                    type="password"
                    value={password}
                  />
                  <small className="lobby-field-hint">
                    A password makes this a private lobby. Leave it blank to make the lobby public.
                  </small>
                </label>
                {/* Choose the accent color for the new lobby. */}
                <fieldset className="lobby-color-field">
                  <legend>Lobby color</legend>

                  <div className="lobby-color-options">
                    {LOBBY_COLORS.map((color) => (
                      <button
                        key={color.id}
                        type="button"
                        className={`lobby-color-option ${
                          lobbyColor === color.id ? 'is-selected' : ''
                        }`}
                        style={{ '--swatch-color': color.hex }}
                        aria-label={`Choose ${color.label} lobby color`}
                        aria-pressed={lobbyColor === color.id}
                        onClick={() => setLobbyColor(color.id)}
                      >
                        <span className="lobby-color-swatch" />
                        <span>{color.label}</span>
                      </button>
                    ))}
                  </div>

                  <small className="lobby-field-hint">
                    This color will be visible to everyone who joins your lobby.
                    You can change it later as the host.
                  </small>
                </fieldset>
                {error && <p className="lobby-error" role="alert">{error}</p>}
                <div className="lobby-actions">
                  <button
                    type="button"
                    className="lobby-secondary-button"
                    disabled={isSubmitting}
                    onClick={() => setIsCreateOpen(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="lobby-primary-button" disabled={isSubmitting}>
                    {isSubmitting ? 'Creating…' : 'Create lobby'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}

        {error && <p className="lobby-error" role="alert">{error}</p>}
        <button type="button" className="lobby-secondary-button lobby-back-button" onClick={onBack}>
          Back to race modes
        </button>
      </section>
    </main>
  )
}

export default LobbyScreen
