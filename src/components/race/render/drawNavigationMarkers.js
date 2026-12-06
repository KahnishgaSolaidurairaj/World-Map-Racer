// Draws screen-edge arrows that point toward race opponents.
export function drawNavigationMarkers(ctx, canvas, player, targets, pixelsPerMeter = 6) {
  if (!targets.length) return

  // Undo the world-camera transform and draw in screen coordinates.
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)

  const centerX = canvas.width / 2
  const centerY = canvas.height / 2
  const margin = 34
  const radiusX = Math.max(20, centerX - margin)
  const radiusY = Math.max(20, centerY - margin)

  for (const target of targets) {
    const dx = target.x - player.x
    const dy = target.y - player.y
    if (Math.hypot(dx, dy) < 0.1) continue

    // Convert world direction to screen direction, accounting for the camera's scale.
    const screenX = dx * pixelsPerMeter
    const screenY = dy * pixelsPerMeter
    const angle = Math.atan2(screenY, screenX)
    const edgeScale = 1 / Math.max(Math.abs(Math.cos(angle)) / radiusX, Math.abs(Math.sin(angle)) / radiusY)
    const x = centerX + Math.cos(angle) * edgeScale
    const y = centerY + Math.sin(angle) * edgeScale

    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.fillStyle = target.color || '#ffd23f'
    ctx.beginPath()
    ctx.moveTo(10, 0)
    ctx.lineTo(-7, -7)
    ctx.lineTo(-4, 0)
    ctx.lineTo(-7, 7)
    ctx.closePath()
    ctx.fill()
    ctx.restore()

    ctx.font = 'bold 11px sans-serif'
    ctx.textAlign = x > centerX ? 'right' : 'left'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#ffffff'
    const labelX = x + (x > centerX ? -12 : 12)
    ctx.fillText(target.label || 'Rival', labelX, y)
  }

  ctx.restore()
}