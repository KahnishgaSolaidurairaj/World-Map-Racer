export function buildLeaderboard({raceInfo, otherCars, playerName, isMultiplayer}) {
    const {phase, winner, winnerTime} = raceInfo
    const raceOver = phase === 'finished'
    const youFinished = isMultiplayer
        ? Boolean(raceInfo.playerFinished)
        : raceOver && winner === 'player'    
    const entries = [{
        id: 'you',
        name: isMultiplayer ? `${playerName} (You)`: 'You',
        isYou: true,
        finished: youFinished,
        time: youFinished ? winnerTime : null,
        progress: raceInfo.playerProgress ?? 0,
    }]

    if (!isMultiplayer) {
        const npcFinished = raceOver && winner === 'npc'
        entries.push({
            id: 'npc',
            name: 'Rival',
            isYou: false,
            finished: npcFinished,
            time: npcFinished ? winnerTime : null,
            progress: raceInfo.npcProgress ?? 0,
        }) 
    } else {
        otherCars.forEach((racer) => {
            entries.push({
                id: racer.id,
                name: racer.name || 'Racer',
                isYou: false,
                finished: racer.phase === 'finished',
                time: Number.isFinite(racer.raceTime) ? racer.raceTime : null,
                progress: racer.progress ?? 0,
            })
        })
    }
    entries.sort((a, b) => {
        if (a.finished !== b.finished) return a.finished ? -1 : 1
        if (a.finished && b.finished) return (a.time ?? Infinity) - (b.time ?? Infinity)
        return b.progress - a.progress
        })

    return entries.map((entry, index) => ({ ...entry, place: index + 1 }))
}