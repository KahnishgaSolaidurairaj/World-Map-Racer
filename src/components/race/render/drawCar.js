export function drawCar(ctx, car) {
    const {x, y, heading, width = 1.6, length = 3.2, color = '#e10600' } = car
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(heading)

    ctx.fillStyle = color
    ctx.fillRect(-width / 2, -length / 2, width, length)
    
    ctx.fillStyle = '#111'
    ctx.fillRect(-width /2 + 0.15, -length /2 + 0.2, width -0.3, length * 0.28)

    const headlightY = -length / 2 + 0.02
    for (const side of [-1, 1]) {
        const headlightX = side * (width * 0.31)
        ctx.fillStyle = '#202326'
        ctx.fillRect(headlightX - 0.23, headlightY - 0.08, 0.46, 0.3)
        ctx.fillStyle = '#fff1a8'
        ctx.fillRect(headlightX - 0.17, headlightY - 0.05, 0.34, 0.2)
    }

    ctx.restore()
}

const ordinal = (n) => {
    const s = ['th', 'st', 'nd', 'rd'], v = n % 100
    return n + (s[(v - 20) % 10] || s[v] || s[0])
}

export function drawCarLabel(ctx, car, name, place) {
    ctx.save()
    ctx.translate(car.x, car.y)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    if (place) {
        ctx.beginPath()
        ctx.arc(0, -3.6, 1.5, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(15,17,21,0.9)'
        ctx.fill()
        ctx.lineWidth = 0.2
        ctx.strokeStyle = car.color || '#fff'
        ctx.stroke()
        ctx.font = 'bold 1.7px sans-serif'
        ctx.fillStyle = '#ffd23f'
        ctx.fillText(String(place), 0, -3.55)
    }
    if (name) {
        ctx.font = 'bold 1.9px sans-serif'
        ctx.lineWidth = 0.35
        ctx.strokeStyle = 'rgba(0,0,0,0.85)'
        ctx.strokeText(name, 0, -6)
        ctx.fillStyle = '#fff'
        ctx.fillText(name, 0, -6)
    }
    ctx.restore()
}

export { ordinal }