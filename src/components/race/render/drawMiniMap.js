const MAP_W = 190
const MAP_H = 140
const PADDING = 12
const MARGIN = 16
const MAP_RADIUS_METERS = 1500

const boundsCache = new WeakMap()

function getBounds(path, roadNetwork) {
    const cacheKey = roadNetwork?.length ? roadNetwork : path
    const cached = boundsCache.get(cacheKey)
    if (cached) return cached
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity

    const points = [
        ...(roadNetwork?.flatMap((road) =>
            (road.points ?? []).filter((point) =>
                Math.hypot(point.x, point.y) <= MAP_RADIUS_METERS
            )
        ) ?? []),
        ...path,
    ]
    for (const point of points) {
        if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue
        if (point.x < minX) minX = point.x
        if (point.x > maxX) maxX = point.x
        if (point.y < minY) minY = point.y
        if (point.y > maxY) maxY = point.y
    }

    const bounds = {minX, maxX, minY, maxY}
    boundsCache.set(cacheKey, bounds)
    return bounds
}

const clamp = (value, low, high) => Math.max(low, Math.min(high, value))

export function drawMiniMap(ctx, canvas, path, racers, roadNetwork = null) {
    if (!path || path.length < 2) return
    const {minX, maxX, minY, maxY} = getBounds(path, roadNetwork)
    if (![minX, maxX, minY, maxY].every(Number.isFinite)) return
    const worldW = Math.max(maxX - minX, 1)
    const worldH = Math.max(maxY - minY, 1)
    const scale = Math.min(
        (MAP_W - PADDING * 2) / worldW,
        (MAP_H - PADDING * 2) / worldH
    )

    const left = MARGIN
    const top = canvas.height - MAP_H - MARGIN
    const offsetX = left + (MAP_W - worldW * scale) / 2
    const offsetY = top + (MAP_H - worldH * scale) / 2

    const toMap = (x, y) => ({
        x: clamp(offsetX + (x - minX) * scale, left + 4, left + MAP_W - 4),
        y: clamp(offsetY + (y - minY) * scale, top + 4, top + MAP_H - 4),
    })

    ctx.save()
    ctx.setTransform( 1, 0, 0, 1, 0, 0)
    ctx.fillStyle = 'rgba(15, 17, 21, 0.85)'
    ctx.fillRect(left, top, MAP_W, MAP_H)
    ctx.strokeStyle = '#33363c'
    ctx.lineWidth = 1
    ctx.strokeRect(left, top, MAP_W, MAP_H)

    const roads = roadNetwork?.filter((road) =>
        Array.isArray(road.points) && road.points.length > 1
    ) ?? []
    if (roads.length) {
        ctx.beginPath()
        for (const road of roads) {
            let drawing = false
            road.points.forEach((point) => {
                if (Math.hypot(point.x, point.y) > MAP_RADIUS_METERS) {
                    drawing = false
                    return
                }
                const m = toMap(point.x, point.y)
                if (drawing) ctx.lineTo(m.x, m.y)
                else {
                    ctx.moveTo(m.x, m.y)
                    drawing = true
                }
            })
        }
        ctx.lineJoin = 'round'
        ctx.lineWidth = 2
        ctx.strokeStyle = '#4a4e57'
        ctx.stroke()
    }

    ctx.beginPath()
    path.forEach((point, index) => {
        const m = toMap(point.x, point.y)
        if (index === 0) ctx.moveTo(m.x, m.y)
        else ctx.lineTo(m.x, m.y)
    })
    ctx.lineJoin = 'round'
    ctx.lineWidth = 3
    ctx.strokeStyle = '#ffd23f'
    ctx.stroke()

    const start = toMap(path[0].x, path[0].y)
    const goal = toMap(path[path.length - 1].x, path[path.length - 1].y)
    ctx.fillStyle = '#f2f5ff'
    ctx.beginPath()
    ctx.arc(start.x, start.y, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#45e08a'
    ctx.beginPath()
    ctx.arc(goal.x, goal.y, 6, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.font = 'bold 9px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#101215'
    ctx.fillText('G', goal.x, goal.y)

    const ordered = [...racers].sort((a,b) => Number(a.isYou) - Number(b.isYou))
    for (const racer of ordered) {
        const m = toMap(racer.x, racer.y) 
        ctx.beginPath()
        ctx.arc(m.x, m.y, racer.isYou ? 5 : 4, 0, Math.PI * 2)
        ctx.fillStyle = racer.color
        ctx.fill()
        if (racer.isYou) {
            ctx.lineWidth = 2
            ctx.strokeStyle = '#ffffff'
            ctx.stroke()
        }
    }

    ctx.restore()
}