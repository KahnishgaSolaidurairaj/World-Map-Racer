//this file checks to make sure the car stays in the boundaries of drivable paths
import { widthForSegment } from "./drawTrack";
const CELL_SIZE = 20
const WALL_MARGIN = -0.8
const MAX_PUSHBACK = 2

//turns the grid coordinates into a text label
function cellKey(cx, cy) {
    return `${cx}, ${cy}`
}

function distanceToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax
    const dy = by - ay

    const lengthSq = dx * dx + dy * dy

    let t = lengthSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy / lengthSq)
    t = Math.max(0, Math.min(1, t))

    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

export function buildRoadIndex(roadNetwork, trackData, widthMultiplier = 1) {
    const cells = new Map()
    function addPolyLine(points, widthM, closed) {
        if (!points || points.length < 2) return
        const half = widthM / 2
        const segmentCount = closed ? points.length : points.length - 1

        for (let i = 0; i < segmentCount; i++) {
            const a = points[i]
            const b = points[(i + 1) % points.length]
            const segment = {ax: a.x, ay: a.y, bx: b.x, by: b.y, half }

            const minCx = Math.floor((Math.min(a.x, b.x) - half) / CELL_SIZE)
            const maxCx = Math.floor((Math.max(a.x, b.x) + half) / CELL_SIZE)
            const minCy = Math.floor((Math.min(a.y, b.y) - half) / CELL_SIZE)
            const maxCy = Math.floor((Math.max(a.y, b.y) + half) / CELL_SIZE)
            
            for (let cx = minCx; cx <= maxCx; cx++) {
                for (let cy = minCy; cy <= maxCy; cy++) {
                const key = cellKey(cx, cy)
                if (!cells.has(key)) cells.set(key, [])
                cells.get(key).push(segment)
                }
            }
        }
    }

    if (roadNetwork) {
        roadNetwork.forEach((road) =>
            addPolyLine(road.points, widthForSegment(road.highwayType) * widthMultiplier, false)
        )
    } else if (trackData) {
        addPolyLine(trackData.points, trackData.widthM * widthMultiplier, true)
    }
    return cells
}

export function isOnRoad(index, x, y) {
    if (!index) return true

    const nearby = index.get(
        cellKey(Math.floor(x / CELL_SIZE), Math.floor(y / CELL_SIZE))
    )

    if (!nearby) return false
    return nearby.some(
        (s) => distanceToSegment(x, y, s.ax, s.ay, s.bx, s.by) <= s.half + WALL_MARGIN
    )
}

function closestPointOnSegment (px, py, ax, ay, bx, by){
    const dx = bx - ax
    const dy = by - ay
    const lengthSq = dx * dx + dy * dy
    
    let t = lengthSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lengthSq
    t = Math.max(0, Math.min(1, t))

    return { x: ax + t * dx, y: ay + t * dy }
}

export function clampToRoad(index, x, y) {
  if (!index) return { x, y, hit: false }

  const cellX = Math.floor(x / CELL_SIZE)
  const cellY = Math.floor(y / CELL_SIZE)

  let best = null
  let bestOvershoot = Infinity

  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      const nearby = index.get(cellKey(cellX + ox, cellY + oy))
      if (!nearby) continue

      for (const s of nearby) {
        const closest = closestPointOnSegment(x, y, s.ax, s.ay, s.bx, s.by)
        const limit = s.half + WALL_MARGIN
        const overshoot = Math.hypot(x - closest.x, y - closest.y) - limit

        if (overshoot < bestOvershoot) {
          bestOvershoot = overshoot
          best = { closest, limit }
        }
      }
    }
  }

  if (!best || bestOvershoot <= 0 || bestOvershoot > MAX_PUSHBACK) {
    return { x, y, hit: false }
  }

  const dx = x - best.closest.x
  const dy = y - best.closest.y
  const scale = best.limit / Math.hypot(dx, dy)

  return {
    x: best.closest.x + dx * scale,
    y: best.closest.y + dy * scale,
    hit: true,
  }
}
