const NPC_COLOR = '#ffd23f'
const REACH_DISTANCE_M = 6
const START_SIDE_OFFSET_M = 1.5
const MAX_NPC_ROAD_DISTANCE_M = 1200

function pathLength(points) {
  let total = 0
  for (let i = 0; i < points.length - 1; i++) {
    total += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y)
  }
  return total
}

//Returns a list of waypoints for the NPC to go around
export function buildNpcPath(roadNetwork, trackData) {

    //True when OSM map loads
    if (roadNetwork && roadNetwork.length > 0) {
        let best = null
        let bestScore = -Infinity

       for (const road of roadNetwork) {
            if (!road.points || road.points.length < 2) continue
            let nearestIndex = 0
            let nearestDistance = Infinity
            for (let index = 0; index < road.points.length; index += 1) {
                const point = road.points[index]
                const distance = Math.hypot(point.x, point.y)
                if (distance < nearestDistance) {
                    nearestIndex = index
                    nearestDistance = distance
                }
            }
            if (nearestDistance > MAX_NPC_ROAD_DISTANCE_M) continue

            let startIndex = nearestIndex
            let endIndex = nearestIndex
            while (
                startIndex > 0 &&
                Math.hypot(road.points[startIndex - 1].x, road.points[startIndex - 1].y) <= MAX_NPC_ROAD_DISTANCE_M
            ) {
                startIndex -= 1
            }
            while (
                endIndex < road.points.length - 1 &&
                Math.hypot(road.points[endIndex + 1].x, road.points[endIndex + 1].y) <= MAX_NPC_ROAD_DISTANCE_M
            ) {
                endIndex += 1
            }

            const localRoad = road.points.slice(startIndex, endIndex + 1)
            if (localRoad.length < 2) continue
            const localNearestIndex = nearestIndex - startIndex
            const forward = localRoad.slice(localNearestIndex)
            const reverse = localRoad.slice(0, localNearestIndex + 1).reverse()
            const forwardLength = pathLength(forward)
            const reverseLength = pathLength(reverse)
            const route = forwardLength >= reverseLength ? forward : reverse
            const length = pathLength(route)
            if (length < 60) continue
            if (Math.hypot(route[0].x - route.at(-1).x, route[0].y - route.at(-1).y) < 30) continue
            const isHighway = /^(motorway|trunk)/.test(road.highwayType ?? '')
            const score =
                Math.min(length, 800) -
                nearestDistance * 0.5 +
                (road.name ? 300 : 0) -
                (isHighway ? 500 : 0)
            if (score > bestScore) {
                best = route
                bestScore = score
            }
        }

    if (!best) return null

    return best
    }

  return trackData?.points ?? null
}

export function createNpc(path, { maxSpeed = 24, color = NPC_COLOR } = {}) {
  const first = path[0]
  const second = path[1]
  const heading = Math.atan2(second.x - first.x, -(second.y - first.y))

  return {
    path,
    targetIndex: 1,
    x: first.x + Math.cos(heading) * START_SIDE_OFFSET_M,
    y: first.y + Math.sin(heading) * START_SIDE_OFFSET_M,
    heading,
    velocity: 0,
    maxSpeed,
    color,
  }
}

export function updateNpc(npc, delta) {
    if (npc.finished) return

    const accel = 10
    const brake = 20
    const steerSpeed = 1.8

    let target = npc.path[npc.targetIndex]
    if (Math.hypot(target.x - npc.x, target.y - npc.y) < REACH_DISTANCE_M) {
        if (npc.targetIndex === npc.path.length - 1) {
            npc.finished = true
            npc.velocity = 0
            return
        }
        npc.targetIndex += 1
        target = npc.path[npc.targetIndex]
    }

    const dx = target.x - npc.x
    const dy = target.y - npc.y
    const desiredHeading = Math.atan2(dx, -dy)

    let error = desiredHeading - npc.heading
    error = Math.atan2(Math.sin(error), Math.cos(error))

    const maxTurn = steerSpeed * delta
    if (npc.velocity > 0.1) {
        npc.heading += Math.max(-maxTurn, Math.min(maxTurn, error))
    }

    const cornering = 1 - Math.min(1, Math.abs(error) / (Math.PI / 2))
    const targetSpeed = npc.maxSpeed * (0.35 + 0.65 * cornering)

    if (npc.velocity < targetSpeed) {
        npc.velocity = Math.min(npc.velocity + accel * delta, targetSpeed)
    } else {
        npc.velocity = Math.max(npc.velocity - brake * delta, targetSpeed)
    }

    npc.x += Math.sin(npc.heading) * npc.velocity * delta
    npc.y -= Math.cos(npc.heading) * npc.velocity * delta
}