// Tasks the player drives over while roaming.
// The reward values here are only used for the on-screen preview.
// The real payout is decided by the award_roam_task function in supabase/roam.sql,
// so these must stay in step with the roam_task_types table.
export const ROAM_TASK_TYPES = [
  { id: 'collectible', label: 'Fuel Can', icon: '⛽', reward: 3, radius: 6 },
  { id: 'checkpoint', label: 'Checkpoint', icon: '🚩', reward: 5, radius: 8 },
  { id: 'delivery', label: 'Delivery', icon: '📦', reward: 10, radius: 7 },
]

// Keep tasks apart so the player has to actually drive between them.
const MIN_SPACING_M = 45

// Don't drop a task on top of where the car spawns.
const MIN_START_DISTANCE_M = 30

function distanceBetween(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

// Every point of every road is a possible task location.
function collectCandidatePoints(roadNetwork, trackData) {
  if (roadNetwork) {
    return roadNetwork.flatMap((segment) => segment.points ?? [])
  }

  return trackData?.points ?? []
}

function shuffle(items) {
  const copy = [...items]

  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }

  return copy
}

/**
 * Scatters tasks across the loaded map.
 *
 * Returns an array of { id, kind, label, icon, reward, radius, x, y }.
 * Returns an empty array when there is no map to place them on.
 */
export function generateRoamTasks(roadNetwork, trackData, taskCount = 8) {
  const candidates = collectCandidatePoints(roadNetwork, trackData)

  if (candidates.length < 2) {
    return []
  }

  // The car spawns on the first point, the same way RaceCanvas does it.
  const startPoint = trackData?.points?.[0] ?? roadNetwork?.[0]?.points?.[0] ?? { x: 0, y: 0 }

  const chosenPoints = []

  for (const point of shuffle(candidates)) {
    if (chosenPoints.length >= taskCount) {
      break
    }

    if (distanceBetween(point, startPoint) < MIN_START_DISTANCE_M) {
      continue
    }

    // Skip anything that crowds a task we already placed.
    const isCrowded = chosenPoints.some(
      (chosen) => distanceBetween(chosen, point) < MIN_SPACING_M
    )

    if (isCrowded) {
      continue
    }

    chosenPoints.push(point)
  }

  return chosenPoints.map((point, index) => {
    const taskType = ROAM_TASK_TYPES[index % ROAM_TASK_TYPES.length]

    return {
      id: `${taskType.id}-${index}`,
      kind: taskType.id,
      label: taskType.label,
      icon: taskType.icon,
      reward: taskType.reward,
      radius: taskType.radius,
      x: point.x,
      y: point.y,
    }
  })
}
