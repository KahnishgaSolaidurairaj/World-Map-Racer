// The four car colors available to the player.
import { CAR_COLORS } from '../data/carColors'

// Selected color picker
function ColorPicker({ selectedColor, onSelect }) {
  return (
    <div className="color-selection">
      <p className="section-label">Car Color</p>

      <div className="car-colors">
        {CAR_COLORS.map((color) => {
          // Checking if this is the color currently selected.
          const isSelected = selectedColor === color.id

          return (
            <button
              key={color.id}
              type="button"
              className={`car-color-option ${
                isSelected ? 'selected' : ''
              } ${color.id}`}
              onClick={() => onSelect(color.id)}
              aria-label={`${color.label} car`}
              aria-pressed={isSelected}
            >
              {/* Show a check mark inside the selected color. */}
              {isSelected && <span>✓</span>}
            </button>
          )
        })}
      </div>

      {/* Displaying the name underneath each color. */}
      <div className="color-labels">
        {CAR_COLORS.map((color) => (
          <span key={color.id}>{color.label}</span>
        ))}
      </div>
    </div>
  )
}

export default ColorPicker