
import './RaceModeSelect.css'

function RaceModeSelect({ onSelect, onBack }) {
  return (
    <main className="race-mode-screen">
      <section className="race-mode-panel">
        <p className="race-mode-kicker">CHOOSE YOUR RACE MODE</p>

        <h1>How do you want to race?</h1>

        <p className="race-mode-subtitle">
          Race against the computer or compete with your friends.
        </p>

        <div className="race-mode-options">
          <button
            type="button"
            className="race-mode-option"
            onClick={() => onSelect('single')}
          >
            <span className="race-mode-icon" aria-hidden="true">
              🏁
            </span>

            <strong>Single Player</strong>

            <span>
              Race against NPCs and challenge yourself on the track.
            </span>

            <span className="race-mode-tag">
              RACE AGAINST NPCs
            </span>
          </button>

          <button
            type="button"
            className="race-mode-option"
            onClick={() => onSelect('multiplayer')}
          >
            <span className="race-mode-icon" aria-hidden="true">
              🏎️
            </span>

            <strong>Multiplayer</strong>

            <span>
              Join a race with your friends or host your own race.
            </span>

            <span className="race-mode-tag multiplayer-tag">
              RACE WITH FRIENDS
            </span>
          </button>
        </div>

        <button
          type="button"
          className="race-mode-back"
          onClick={onBack}
        >
          Back to Race or Roam
        </button>
      </section>
    </main>
  )
}

export default RaceModeSelect
