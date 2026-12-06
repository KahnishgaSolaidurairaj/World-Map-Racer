export function createRaceStats() {
    return {
        topSpeedKmh: 0,
        distanceM: 0,
        collisions: 0,
        lastHitAt: 0,
    }
}

export function updateRaceStats(stats, car, delta) {
    const speedKmh = Math.abs(car.velocity) * 3.6
    if (speedKmh > stats.topSpeedKmh) stats.topSpeedKmh = speedKmh
    stats.distanceM += Math.abs(car.velocity) * delta
}

export function summarizeStats(stats, elapsedSeconds) {
    return {
        topSpeedKmh: stats.topSpeedKmh,
        avgSpeedKmh: elapsedSeconds > 0 ? (stats.distanceM / elapsedSeconds) * 3.6 : 0,
        distanceM: stats.distanceM,
        collisions: stats.collisions,
    }
}

export function routeProgress(progress, path, car) {
    if (progress.finished) return 1
    const len = path.length
    const index = Math.min(progress.nextIndex, len - 1)
    const prev = path[index - 1]
    const target = path[index]
    const segLen = Math.hypot(target.x - prev.x, target.y - prev.y) || 1
    const frac = car
        ? Math.max(0, Math.min(1, 1 - Math.hypot(target.x - car.x, target.y - car.y) / segLen))
        : 0
    return (index - 1 + frac) / (len - 1)
}