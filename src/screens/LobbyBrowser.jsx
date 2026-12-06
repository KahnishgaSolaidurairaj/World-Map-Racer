import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import './RaceModeSelect.css'
import './WelcomeScreen.css'
import './LobbyBrowser.css'

function LobbyBrowser({ onJoined, onBack }) {
    const [lobbies, setLobbies] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [search, setSearch] = useState('')
    const [refreshKey, setRefreshKey] = useState(0)
    const [showCreate, setShowCreate] = useState(false)
    const [createForm, setCreateForm] = useState({ name: '', password: '', maxPlayers: 4 })
    const [passwordPrompt, setPasswordPrompt] = useState(null)
    const [busy, setBusy] = useState(false)

    useEffect(() => {
        let isMounted = true

        async function loadLobbies() {
            const { data, error: loadError } = await supabase
            .from('lobbies')
            .select('id, name, has_password, max_players, lobby_players(count)')
            .eq('status', 'waiting')
            .order('created_at', { ascending: false })
        
            if (!isMounted) return
            if(loadError) {
                setError(loadError.message)
            } else {
                setLobbies(data)
                setError('')
            }
            setLoading(false)
        }
        loadLobbies()
        return () => {
            isMounted = false
        }

    }, [refreshKey])

    const visibleLobbies = useMemo(() => {
        const term = search.trim().toLowerCase()
        return lobbies.filter((lobby) => lobby.name.toLowerCase().includes(term))
    }, [lobbies, search])

    function refresh() {
        setLoading(true)
        setRefreshKey((key) => key + 1)
    }

    async function joinLobby(lobby, password = '') {
        setBusy(true)
        setError('')

        const { data, error: joinError } = await supabase.rpc('join_lobby', {
            requested_lobby_id: lobby_id,
            lobby_password: password,
        })
        setBusy(false)

        if(joinError) {
            setError(joinError.message)
            return
        }

        onJoined(data)
    }
    
    function handleJoinClick(lobby) {
        if (lobby.has_password) {
            setPasswordPrompt({ lobby, value: '' })
        } else {
            joinLobby(lobby)
        }
    }

    function handlePasswordSubmit(event) {
        event.preventDefault()
        joinLobby(passwordPrompt.lobby, passwordPrompt.value)
    }

    async function handleCreate(event) {
        event.preventDefault()
        if (createForm.name.trim().length < 3) {
            setError('Lobby name must be at least 3 characters.')
            return
        }

        setBusy(true)
        setError('')

        const { data, error: createError } = await supabase.rpc('create_lobby', {
            lobby_name: createForm.name,
            lobby_password: createForm.password,
            lobby_max_players: Number(createForm.maxPlayers),
        })
        setBusy(false)

        if (createError) {
            setError(createError.message)
            return
        }
        onJoined(data)
    }
    
    return (
        <main className="race-mode-screen">
            <section className="race-mode-panel">
                <p className="race-mode-kicker">MULTIPLAYER</p>
                <h1>Find a Lobby</h1>
                <p className="race-mode-subtitle">
                    Join a public lobby, enter a password for a private one, or host your own.
                </p>
                {error && (
                    <p className="field-error" role="alert">
                        {error}
                    </p>
                )}
                <div className="lobby-toolbar">
                    <input 
                        type="search"
                        className="lobby-search"
                        placeholder="Search Lobbies"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        aria-label="Search lobbies"
                    />
                    <button type="button" className="race-mode-back" onClick={refresh}>
                        Refresh
                    </button>
                    <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => setShowCreate((isOpen) => !isOpen)}
                    >
                        {showCreate ? 'Cancel' : 'Create lobby'}
                    </button>
                </div>
                {showCreate && (
                    <form className="lobby-create" onSubmit={handleCreate}>
                        <div className="field">
                            <label htmlFor="lobby-name">Lobby name</label>
                            <input
                                id="lobby-name"
                                type="text"
                                maxLength={30}
                                value={createForm.name}
                                onChange={(event) => 
                                    setCreateForm((form) => ({...form, name: event.target.value}))
                                }
                            />
                        </div>
                        <div className="field">
                            <label htmlFor="lobby-password">Password (optional)</label>
                            <input
                                id="lobby-password"
                                type="password"
                                autoComplete="new-password"
                                value={createForm.password}
                                onChange={(event) =>
                                    setCreateForm((form) => ({ ...form, password: event.target.value }))
                                }
                            />
                        </div>
                        <div className="field">
                            <label htmlFor="lobby-size">Max Players</label>
                            <select
                                id="lobby-size"
                                value={createForm.maxPlayers}
                                onChange={(event) =>
                                    setCreateForm((form) => ({ ...form, maxPlayers: event.target.value }))
                                }
                            >
                                {[2, 3, 4, 5, 6, 7, 8].map((size) => (
                                    <option key={size} value={size}>
                                        {size}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <button type="submit" className="btn btn-primary" disabled={busy}>
                            {busy ? 'Creating...' : 'Create & enter lobby'}
                        </button>
                    </form>
                )}
                {passwordPrompt && (
                    <form className="lobby-create" onSubmit={handlePasswordSubmit}>
                        <div className="field">
                            <label htmlFor="join-password">
                                Password for {passwordPrompt.lobby.name}
                            </label>
                            <input
                                id="join-password"
                                type="password"
                                autoFocus
                                value={passwordPrompt.value}
                                onChange={(event) =>
                                    setPasswordPrompt((prompt) => ({ ...prompt, value: event.target.value }))
                                }
                            />
                        </div>
                        <div className="lobby-prompt-actions">
                            <button type="submit" className="btn btn-primary" disabled={busy}>
                                Join
                            </button>
                            <button
                                type="button"
                                className="race-mode-back"
                                onClick={() => setPasswordPrompt(null)}
                            >
                                Cancel
                            </button>
                        </div>
                    </form>
                )}
                <div className="lobby-list">
                    {loading && <p className="lobby-empty">Loading lobbies...</p>}

                    {!loading && visibleLobbies.length === 0 && (
                        <p className="lobby-empty">
                            No open lobbies found. Create one and invite your friends!
                        </p>
                    )}

                    {visibleLobbies.map((lobby) => {
                        const playerCount = lobby.lobby_players?.[0]?.count ?? 0
                        const isFull = playerCount >= lobby.max_players

                        returb (
                            <div className="lobby-row" key={lobby.id}>
                                <div>
                                    <strong>
                                        {lobby.has_password ? '🔒 ' : '🌐 ' }
                                        {lobby.nsme}
                                    </strong>
                                    <span>
                                        {playerCount}/{lobby.max_players} players
                                    </span>
                                </div>

                                <button 
                                    type="button"
                                    className="btn btn-ghost lobby-join"
                                    disabled={busy || isFull}
                                    onClick={() => handleJoinClick(lobby)}
                                >
                                    {isFull ? 'Full' : 'Join'}
                                </button>
                            </div>
                        )
                    })}
                </div>
                <button type="button" className="race-mode-back" onClick={onBack}>
                    Back to race modes
                </button>
            </section>
        </main>
    )
}

export default LobbyBrowser