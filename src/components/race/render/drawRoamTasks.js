// Draws the roam task pickups on the map, in world metres.
// Tasks already collected are skipped.
export function drawRoamTasks(ctx, tasks, collectedIds, now) {
  if (!tasks || tasks.length === 0) return

  ctx.save()

  tasks.forEach((task) => {
    if (collectedIds.has(task.id)) return

    // Gentle pulse so pickups stand out against the road.
    const pulse = 1 + Math.sin(now / 300 + task.x) * 0.08
    const radius = task.radius * pulse

    ctx.beginPath()
    ctx.arc(task.x, task.y, radius, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(255, 210, 63, 0.16)'
    ctx.fill()

    ctx.lineWidth = 0.5
    ctx.strokeStyle = '#ffd23f'
    ctx.stroke()

    ctx.font = `${task.radius}px sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#ffffff'
    ctx.fillText(task.icon, task.x, task.y)
  })

  ctx.restore()
}
