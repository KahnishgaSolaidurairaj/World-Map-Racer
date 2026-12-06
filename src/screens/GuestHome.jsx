
import './RaceModeSelect.css'

// This screen lets a guest choose Race or Roam.
// Both options use the existing game navigation in App.jsx.
function GuestHome({ onSelect, onBack, isGuest }) {
  return (
    <main className="race-mode-screen">
      <section className="race-mode-panel">

        <p className="race-mode-kicker">
          CHOOSE YOUR PATHWAY
        </p>

        <h1>How do you want to drive?</h1>

        <p className="race-mode-subtitle">
          Pick a pathway to start. You can switch back anytime.
        </p>

        <div className="race-mode-options">

          {/* Race sends the player to the single/multiplayer choice. */}
          <button
            type="button"
            className="race-mode-option"
            onClick={() => onSelect('race')}
          >
            <span className="race-mode-icon" aria-hidden="true">
              🏁
            </span>

            <strong>Race</strong>

            <span>
              Compete against opponents or race with friends.
            </span>

            <span className="race-mode-tag">
              RACE AGAINST OTHERS
            </span>
          </button>

          {/* Roam opens the map and task-collection gameplay. */}
          <button
            type="button"
            className="race-mode-option"
            onClick={() => onSelect('roam')}
          >
            <span className="race-mode-icon" aria-hidden="true">
              🧭
            </span>

            <strong>Roam</strong>

            <span>
              Explore the map at your own pace and complete tasks.
            </span>

            <span className="race-mode-tag multiplayer-tag">
              EARN SPEEDBUCKS
            </span>
          </button>

        </div>

        <button
          type="button"
          className="race-mode-back"
          onClick={onBack}
        >
          {isGuest ? 'Exit guest session' : 'Back to garage'}
        </button>

      </section>
    </main>
  )
}

export default GuestHome
