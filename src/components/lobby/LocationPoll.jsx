import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient'
import './LocationPoll.css'

export default function LocationPoll({ lobbyId, players, playerName, accent }) {
  const [poll, setPoll] = useState([])
  const [newLocation, setNewLocation] = useState('')
  const [currentUserId, setCurrentUserId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const refreshPoll = useCallback(async () => {
    const { data, error: pollError } = await supabase.rpc(
      'get_lobby_location_poll',
      {
        requested_lobby_id: lobbyId,
      }
    )

    if (pollError) {
      setError(pollError.message)
      return
    }

    setPoll(data?.options || [])
    setCurrentUserId(data?.current_user_id || '')
    setError('')
  }, [lobbyId])

  useEffect(() => {
    refreshPoll()

    const timer = window.setInterval(refreshPoll, 2500)

    return () => window.clearInterval(timer)
  }, [refreshPoll])

  async function addOption(event) {
    event.preventDefault()

    const label = newLocation.trim()

    if (!label || busy) return

    setBusy(true)

    const { error: actionError } = await supabase.rpc(
      'add_lobby_location_option',
      {
        requested_lobby_id: lobbyId,
        requested_location: label,
      }
    )

    setBusy(false)

    if (actionError) {
      setError(actionError.message)
    } else {
      setNewLocation('')
      refreshPoll()
    }
  }

  async function vote(optionId) {
    if (busy) return

    setBusy(true)

    const { error: actionError } = await supabase.rpc(
      'vote_lobby_location',
      {
        requested_lobby_id: lobbyId,
        requested_option_id: optionId,
      }
    )

    setBusy(false)

    if (actionError) {
      setError(actionError.message)
    } else {
      refreshPoll()
    }
  }

  const myVote = poll.find((option) =>
    option.voters?.some((voter) => voter.id === currentUserId)
  )

  const totalVotes = poll.reduce(
    (sum, option) => sum + (option.voters?.length || 0),
    0
  )

  return (
    <section
      className="location-poll"
      style={{ '--poll-accent': accent || '#26DCE0' }}
    >
      <div className="location-poll-heading">
        <div>
          <p className="location-poll-kicker">
            RACE SETUP / COMMUNITY VOTE
          </p>
          <h2>CHOOSE YOUR LOCATION</h2>
        </div>

        <span className="location-poll-count">
          {totalVotes} VOTES
        </span>
      </div>

      <p className="location-poll-description">
        Vote for the track your lobby should race on. Every racer gets one vote.
      </p>

      <div className="location-poll-options">
        {poll.map((option) => {
          const voters = option.voters || []
          const selected = myVote?.id === option.id

          const percentage = totalVotes
            ? Math.round((voters.length / totalVotes) * 100)
            : 0

          return (
            <article
              className={`location-poll-option ${selected ? 'is-voted' : ''}`}
              key={option.id}
            >
              <div className="location-poll-option-top">
                <div className="location-poll-option-name">
                  <strong>{option.name}</strong>

                  {option.name === 'Default Map' && (
                    <span className="location-poll-default">
                      (DEFAULT)
                    </span>
                  )}
                </div>

                <span className="location-poll-vote-count">
                  {voters.length}{' '}
                  {voters.length === 1 ? 'VOTE' : 'VOTES'}
                </span>
              </div>

              <div className="location-poll-meter">
                <span style={{ width: `${percentage}%` }} />
              </div>

              <div className="location-poll-option-bottom">
                <div className="location-poll-voters">
                  {voters.length ? (
                    voters.map((voter) => (
                      <span
                        className="location-poll-voter"
                        key={voter.id}
                      >
                        {voter.name}
                        {voter.id === currentUserId ? ' (YOU)' : ''}
                      </span>
                    ))
                  ) : (
                    <span className="location-poll-no-votes">
                      No votes yet
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  className="location-poll-vote-button"
                  disabled={busy || selected}
                  onClick={() => vote(option.id)}
                >
                  {selected
                    ? 'YOUR VOTE'
                    : myVote
                      ? 'CHANGE VOTE'
                      : 'VOTE'}
                </button>
              </div>
            </article>
          )
        })}
      </div>

      <form className="location-poll-add" onSubmit={addOption}>
        <label htmlFor="new-race-location">
          ADD A LOCATION
        </label>

        <div className="location-poll-add-row">
          <input
            id="new-race-location"
            value={newLocation}
            onChange={(event) => setNewLocation(event.target.value)}
            maxLength={50}
            placeholder="Suggest another track..."
          />

          <button
            type="submit"
            disabled={busy || !newLocation.trim()}
          >
            ADD OPTION
          </button>
        </div>

        <small>
          Anyone in the lobby can suggest a location. Duplicate options are not allowed.
        </small>
      </form>

      <div className="location-poll-footer">
        {myVote
          ? `You voted for ${myVote.name}. You can change your vote anytime.`
          : 'You have not voted yet.'}
      </div>

      {error && (
        <p className="location-poll-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
