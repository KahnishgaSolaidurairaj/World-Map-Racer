// TIRE DRIVING STATS:
// These values control how the different tires affect the player's car while driving.
// These are GAME BALANCE values for World Map Racer. (They are not intended to represent real tire physics.)

export const TIRE_STATS = {

  // Soft is the free/default tire.
  soft: {
    maxSpeedMultiplier: 1.00,
    steerMultiplier: 1.00,
  },

  // Wet tires reduce speed slightly but improve steering
  // in the game's wet-weather setup.
  wet: {
    maxSpeedMultiplier: 0.88,
    steerMultiplier: 1.08,
  },

  // Medium tires provide a balanced setup.
  medium: {
    maxSpeedMultiplier: 0.97,
    steerMultiplier: 1.02,
  },

  // Hard tires emphasize longer-distance/endurance driving.
  hard: {
    maxSpeedMultiplier: 0.92,
    steerMultiplier: 0.95,
  },
}


// TIRE BENEFITS:
// These descriptions explain the actual gameplay effects of each tire.
// They are displayed in the Profile garage and the Weather panel.
export const TIRE_BENEFITS = {
  soft:
    'Keeps the standard balance of speed and steering (1.00x each).',

  wet:
    'Improves steering response by 8%, but reduces maximum speed by 12%.',

  medium:
    'Offers a near-standard balance: 2% more steering response and 3% less maximum speed.',

  hard:
    'Designed for the game’s endurance-oriented setup, with 8% lower maximum speed and 5% lower steering response.',
}
