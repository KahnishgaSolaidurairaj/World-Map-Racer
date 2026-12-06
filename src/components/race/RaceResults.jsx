import './RaceResults.css'

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--'
  const minutes = Math.floor(seconds / 60)
  const rest = (seconds % 60).toFixed(2).padStart(5, '0')
  return `${minutes}:${rest}`
}

function RaceResults({ leaderboard, stats, isMultiplayer, onRaceAgain, onExit }) {
  const you = leaderboard.find((entry) => entry.isYou)
  const winner = leaderboard[0]
  const isWin = Boolean(you?.finished) && you.place === 1
  const statItems = [
    { label: 'Finish time', value: you?.finished ? formatTime(you.time) : 'DNF' },
    { label: 'Top speed', value: `${Math.round(stats.topSpeedKmh)} km/h` },
    { label: 'Avg speed', value: `${Math.round(stats.avgSpeedKmh)} km/h` },
    { label: 'Distance', value: `${(stats.distanceM / 1000).toFixed(2)} km` },
    { label: 'Collisions', value: stats.collisions },
  ]

  return (
    <section
      className={`race-results ${isWin ? 'is-win' : 'is-loss'}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="race-results-title"
    >
      <p className="race-results-kicker">{isWin ? 'VICTORY' : 'DEFEAT'}</p>
      <h2 id="race-results-title">{isWin ? 'You win!' : 'You lose'}</h2>
      <p className="race-results-sub">
        {you?.finished
          ? `You finished #${you.place} in ${formatTime(you.time)}.`
          : `${winner.name} took the win.`}
      </p>

      <div className="race-results-stats">
        {statItems.map((item) => (
          <div key={item.label}>
            <span>{item.label}</span>
            <strong>{item.value}</strong>
          </div>
        ))}
      </div>

      <div className="race-results-board">
        <h3>Leaderboard</h3>
        <ol>
          {leaderboard.map((entry) => (
            <li key={entry.id} className={entry.isYou ? 'is-you' : ''}>
              <span className="race-results-place">{entry.place}</span>
              <span className="race-results-name">{entry.name}</span>
              <strong>
                {entry.finished
                  ? formatTime(entry.time)
                  : `${Math.floor(entry.progress * 100)}% to goal`}
              </strong>
            </li>
          ))}
        </ol>
        {isMultiplayer && (
          <p className="race-results-note">Racers still driving will move into place as they finish.</p>
        )}
      </div>

      <div className="race-results-actions">
        {onRaceAgain && (
          <button type="button" onClick={onRaceAgain}>Race again</button>
        )}
        <button type="button" className="is-secondary" onClick={onExit}>Back to home</button>
      </div>
    </section>
  )
}

export default RaceResults