const CHECKPOINT_RADIUS_M = 10

export function createProgress() {
    return { nextIndex: 1, finished: false }
}

export function updateProgress(progress, car, path) {
    if (progress.finished) return true

    const target = path[progress.nextIndex]
    if (Math.hypot(target.x - car.x, target.y - car.y) > CHECKPOINT_RADIUS_M) return false

    if (progress.nextIndex === path.length - 1) {
        progress.finished = true
    } else {
        progress.nextIndex += 1
    }
    return progress.finished
}