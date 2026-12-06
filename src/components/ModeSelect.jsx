import './ModeSelect.css'

// The two pathways a player can take once they start driving.
// RACE feeds finish times into the leaderboard.
// ROAM lets the player explore the map and complete tasks for SpeedBucks.
export const DRIVE_MODES = [
  {
    id: 'race',
    icon: '🏁',
    label: 'Race',
    description:
      'Compete against other players on the track. Your finish time is recorded and ranked.',
    tag: 'Counts toward the leaderboard',
    tagClass: 'race-tag',
  },
  {
    id: 'roam',
    icon: '🧭',
    label: 'Roam',
    description:
      'Explore the map at your own pace and complete tasks along the way.',
    tag: 'Earn SpeedBucks',
    tagClass: 'roam-tag',
  },
]

/**
 * Asks the player to pick a pathway before driving starts.
 *
 * onSelect is called with the chosen mode id ('race' or 'roam').
 * onCancel closes the modal and keeps the player in the garage.
 */
function ModeSelect({ selectedMode, onSelect, onCancel }) {
  return (
    <div className="mode-modal-backdrop" role="presentation">
      <section
        className="mode-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mode-modal-title"
      >
        <p className="mode-modal-kicker">CHOOSE YOUR PATHWAY</p>

        <h2 id="mode-modal-title">How do you want to drive?</h2>

        <p className="mode-modal-subtitle">
          Pick a pathway to start. You can switch back in the garage anytime.
        </p>

        <div className="mode-options">
          {DRIVE_MODES.map((mode) => (
            <button
              key={mode.id}
              type="button"
              className={
                selectedMode === mode.id
                  ? 'mode-option is-selected'
                  : 'mode-option'
              }
              onClick={() => onSelect(mode.id)}
            >
              <span className="mode-option-icon" aria-hidden="true">
                {mode.icon}
              </span>

              <strong>{mode.label}</strong>

              <span>{mode.description}</span>

              <span className={`mode-option-tag ${mode.tagClass}`}>
                {mode.tag}
              </span>
            </button>
          ))}
        </div>

        <div className="mode-modal-actions">
          <button
            type="button"
            className="mode-cancel-button"
            onClick={onCancel}
          >
            Back to garage
          </button>
        </div>
      </section>
    </div>
  )
}

export default ModeSelect
