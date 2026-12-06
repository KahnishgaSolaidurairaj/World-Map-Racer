import { TIRE_BENEFITS } from '../data/tireStats'
// All of the tires available in the game.
// Soft tires are free by default.
// The other tires must be purchased with SpeedBucks.
export const TIRES = [
  { id: 'wet', label: 'Wet Tire', price: 50 },
  { id: 'soft', label: 'Soft Tire', price: 0 },
  { id: 'medium', label: 'Medium Tire', price: 75 },
  { id: 'hard', label: 'Hard Tire', price: 100 },
]

/*
  TireSelector displays:
  - the four tire choices
  - which tire is selected
  - which tires are locked
  - the Buy Tires button
  - the tire store
*/
function TireSelector({
  selectedTire,
  ownedTires,
  speedBucks,
  showTireStore,
  onSelectTire,
  onBuyTire,
  onToggleStore,
  variant = 'default',
  purchasingTireId = null,
}) {
  return (
    <section
      className={`profile-section tire-selector ${
        variant === 'compact' ? 'tire-selector-compact' : ''
      }`}
    >
      <div className="section-title-row">

        <div>
          <h2>Tires:</h2>

          <p className="section-description">
            Choose the tire that fits the road conditions.
          </p>
        </div>

        {/* Open or close the tire store. */}
        <button
          type="button"
          className="buy-tires-button"
          onClick={onToggleStore}
        >
          {showTireStore ? 'CLOSE STORE' : 'BUY TIRES'}
        </button>
      </div>

      {/* TIRE SELECTION */}
      <div className="tires-grid">
        {TIRES.map((tire) => {
          // Checking if the player owns this tire.
          const isOwned = ownedTires.includes(tire.id)

          // Determining whether this is the selected tire.
          const isSelected = selectedTire === tire.id

          return (
            <button
              key={tire.id}
              type="button"
              className={`tire-option tire-${tire.id} ${
                isSelected ? 'selected' : ''
              } ${!isOwned ? 'locked' : ''}`}
              onClick={() => onSelectTire(tire.id)}
              disabled={!isOwned}
            >
              {/* Check mark above the selected tire. */}
              <span className="tire-check">
                {isSelected ? '✓' : ''}
              </span>

              {/* CSS tire illustration. */}
              <span className="tire-visual">
                <span className="tire-rim" />
              </span>

              {/* Tire name. */}
              <span className="tire-name">
                {tire.label}
              </span>

              {/* Display the gameplay benefit in the full Profile view. */}
              {variant !== 'compact' &&
                <span className="tire-description">
                  {TIRE_BENEFITS[tire.id]}
                </span>
              }

              {/* Locked tires display a lock. */}
              {!isOwned && (
                <span className="lock-label">
                  🔒
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Show the selected tire's benefit in the compact weather-panel view. */}
      {variant === 'compact' && (
        <div className="selected-tire-benefit">
          <span className="selected-tire-benefit-label">
            SELECTED TIRE BENEFIT
          </span>

          <strong>
            {TIRES.find((tire) => tire.id === selectedTire)?.label}
          </strong>

          <p>
            {TIRE_BENEFITS[selectedTire]}
          </p>
        </div>
      )}

      {/* TIRE STORE */}
      {showTireStore && (
        <div className="tire-store">

          <div className="store-header">
            <span>TIRES AVAILABLE</span>

            <span>
              ${speedBucks} SpeedBucks
            </span>
          </div>

          {/* Soft tires are free and already owned, so only showing the purchasable tires here. */}
          {TIRES
            .filter((tire) => tire.id !== 'soft')
            .map((tire) => {

              // Checking if the player already owns the tire.
              const isOwned = ownedTires.includes(tire.id)

              // Checking if the player has enough SpeedBucks.
              const canAfford = speedBucks >= tire.price

              return (
                <div className="store-item" key={tire.id}>

                  <div>
                    <strong>{tire.label}</strong>

                    <span>
                      {isOwned
                        ? 'Owned'
                        : `${tire.price} SpeedBucks`}
                    </span>
                  </div>

                  <button
                    type="button"
                    className="store-buy-button"
                    disabled={isOwned || !canAfford || purchasingTireId === tire.id}
                    onClick={() => onBuyTire(tire)}
                  >
                    {isOwned
                      ? 'OWNED'
                      : purchasingTireId === tire.id
                        ? 'BUYING...'
                        : canAfford
                          ? 'BUY'
                          : 'NOT ENOUGH'}
                  </button>

                </div>
              )
            })}
        </div>
      )}
    </section>
  )
}

export default TireSelector