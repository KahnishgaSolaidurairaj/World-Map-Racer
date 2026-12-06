//Width of finish line
const LINE_WIDTH_M = 8
//Size of each checker square
const SQUARE_M = 0.8

export function drawFinishLine(ctx, path) {
    const goal = path[path.length - 1]
    const previous = path[path.length - 2]
    const heading = Math.atan2(goal.x - previous.x, -(goal.y - previous.y))
    const columns = Math.round(LINE_WIDTH_M / SQUARE_M)

    ctx.save()
    ctx.translate(goal.x, goal.y)
    ctx.rotate(heading)

    for (let col = 0; col < columns; col++) {
        for (let row = 0; row < 2; row++) {
            ctx.fillStyle = (col + row) % 2 === 0 ? '#f2f5ff' : '#0b0c0e'
            ctx.fillRect(
                -LINE_WIDTH_M / 2 + col * SQUARE_M,
                -SQUARE_M + row * SQUARE_M,
                SQUARE_M,
                SQUARE_M
            )
        }
    }

    ctx.restore()
}