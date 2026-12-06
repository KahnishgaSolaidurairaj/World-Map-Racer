const WIDTH_BY_HIGHWAY = {
  motorway: 12,
  trunk: 11,
  primary: 10,
  secondary: 9,
  tertiary: 8,
  residential: 7,
  service: 5,
  unclassified: 7,
  footway: 2,
  path: 1.5,
}

export function widthForSegment(highwayType) {
  return WIDTH_BY_HIGHWAY[highwayType] ?? 6
}

export function drawTrack(ctx, trackData, widthMultiplier = 1) {
    const {points, widthM} = trackData

    if(!points || points.length < 2) return
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for(let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y)
    }
    ctx.closePath()

    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.lineWidth = widthM * widthMultiplier
    ctx.strokeStyle = '#2b2d31'
    ctx.stroke()

    ctx.lineWidth = 0.15
    ctx.setLineDash([1.2, 1.2])
    ctx.strokeStyle =  'rgba(255,255,255,0.6)'
    ctx.stroke()

    ctx.setLineDash([])
    ctx.restore()
}

export function drawRoadNetwork(ctx, network, widthMultiplier = 1) {
    ctx.save()
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'

    network.forEach((segment) =>
        strokeRoad(ctx, segment, widthForSegment(segment.highwayType) * widthMultiplier + 0.4, '#8a8f99')
    )

    network.forEach((segment) =>
        strokeRoad(ctx, segment, widthForSegment(segment.highwayType) * widthMultiplier, '#2b2d31')
    )
    network.forEach((segment) => drawStreetLabel(ctx, segment))

    ctx.restore()
}

function strokeRoad(ctx, segment, width, color) {
    const { points } = segment 
    if (!points || points.length < 2) return
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length; i++) {
         ctx.lineTo(points[i].x, points[i].y)
    }
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.stroke()

}
function drawStreetLabel(ctx, segment) {
    const { points, name } = segment
    if (!name || !points || points.length < 2) return

    // finds the longest straight sub-segment to place the label along
    let bestLength = 0
    let bestIndex = 0
    for (let i = 0; i < points.length - 1; i++) {
        const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y)
        if (len > bestLength) {
            bestLength = len
            bestIndex = i
        }
    }

    const fontSize = 2.2 
    if (bestLength < name.length * fontSize * 0.55) return // too short to fit legibly

    const p1 = points[bestIndex]
    const p2 = points[bestIndex + 1]
    const midX = (p1.x + p2.x) / 2
    const midY = (p1.y + p2.y) / 2
    let angle = Math.atan2(p2.y - p1.y, p2.x - p1.x)

    if (angle > Math.PI / 2 || angle < -Math.PI / 2) angle += Math.PI

    ctx.save()
    ctx.translate(midX, midY)
    ctx.rotate(angle)
    ctx.font = `${fontSize}px sans-serif`
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(name, 0, 0)
    ctx.restore()
}