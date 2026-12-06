import { useEffect, useRef } from "react";
import {drawTrack, drawRoadNetwork} from './render/drawTrack'
import {drawCar, drawCarLabel} from './render/drawCar'
import {drawRoamTasks} from './render/drawRoamTasks'
import { buildRoadIndex, clampToRoad } from './render/roadCollision'
import { buildNpcPath, createNpc, updateNpc } from './render/npcDriver'
import { createProgress, updateProgress } from './render/raceProgress'
import { drawFinishLine } from './render/drawFinishLine'
import { resolveCarCollision, applyCollisionImpulse } from './render/carCollision'
import { drawNavigationMarkers } from './render/drawNavigationMarkers'
import { drawMiniMap } from './render/drawMiniMap'
import { createRaceStats, updateRaceStats, summarizeStats, routeProgress } from './render/raceStats'

const keys = { forward: false, back: false, left: false, right: false}

function useKeyboard() {
    useEffect(() => {
        const setKey = (code, value) => {
            if (code === 'KeyW' || code === 'ArrowUp') keys.forward = value
            if (code === 'KeyS' || code === 'ArrowDown') keys.back = value
            if (code === 'KeyA' || code === 'ArrowLeft') keys.left = value
            if (code === 'KeyD' || code === 'ArrowRight') keys.right = value
        }

        const releaseAll = () => {
            keys.forward = false
            keys.back = false
            keys.left = false
            keys.right = false
        }

        const onDown = (e) => {
            const tag = e.target.tagName
            if (tag === 'INPUT' || tag === 'TEXTAREA') return
            setKey(e.code, true)
        }

        const onUp = (e) => setKey(e.code, false)
        window.addEventListener('keydown', onDown)
        window.addEventListener('keyup', onUp)
        window.addEventListener('blur', releaseAll)

        return () => {
            window.removeEventListener('keydown', onDown)
            window.removeEventListener('keyup', onUp)
            window.removeEventListener('blur', releaseAll)
        }
    }, [])
}


const PIXELS_PER_METER = 6
//Object to lock car in place during race countdown
const IDLE_KEYS = { forward: false, back: false, left: false, right: false }
const COUNTDOWN_MS = 3000
const START_SIDE_OFFSET_M = 1.5
const REMOTE_INTERPOLATION_DELAY_MS = 120

function interpolateRemoteCars(players, snapshotsByPlayer, renderTime) {
    return players.map((player) => {
        const snapshots = snapshotsByPlayer.get(player.id)
        if (!snapshots?.length) return player

        const first = snapshots[0]
        const last = snapshots[snapshots.length - 1]
        if (renderTime <= first.receivedAt) {
            return { ...player, x: first.x, y: first.y, heading: first.heading }
        }
        if (renderTime >= last.receivedAt) return player

        let before = first
        let after = last
        for (let index = 1; index < snapshots.length; index += 1) {
            if (snapshots[index].receivedAt >= renderTime) {
                before = snapshots[index - 1]
                after = snapshots[index]
                break
            }
        }

        const duration = after.receivedAt - before.receivedAt
        if (duration <= 0) return player

        const progress = (renderTime - before.receivedAt) / duration
        const headingDelta = Math.atan2(
            Math.sin(after.heading - before.heading),
            Math.cos(after.heading - before.heading)
        )
        return {
            ...player,
            x: before.x + (after.x - before.x) * progress,
            y: before.y + (after.y - before.y) * progress,
            heading: before.heading + headingDelta * progress,
        }
    })
}

function RaceCanvas({ trackData, roadNetwork, onTelemetry, carSpec = {}, roamTasks = [], onTaskCollected, npcEnabled = false, multiplayerEnabled = false, multiplayerReady = true, multiplayerSlot = 0, raceStartAt = null, collisionResponse = null, onRaceUpdate, otherCars = [], onOtherCarCollision, racePlaces = {} }) {
    useKeyboard()
    const canvasRef = useRef(null)
    const roadWidthMultiplier = roadNetwork ? (multiplayerEnabled ? 1.8 : 1.5) : 1
    const { colorHex = '#e10600', tireStats = {maxSpeedMultiplier: 1, steerMultiplier: 1} } = carSpec
    const startPoint = trackData?.points[0] ?? roadNetwork?.[0]?.points[0] ?? { x: 0, y: 0 }
    const carState = useRef({
        x: startPoint.x,
        y: startPoint.y,
        heading: 0,
        velocity: 0,
        color: colorHex,
    })

    const racePlacesRef = useRef(racePlaces)
    useEffect(() => {
         racePlacesRef.current = racePlaces
    }, [racePlaces])

    useEffect(() => {
        carState.current.color = colorHex
    }, [colorHex])

    const roadIndexRef = useRef(null)
    //Rebuilds map grid whenever a new map loads
    useEffect(() => {
        roadIndexRef.current = buildRoadIndex(roadNetwork, trackData, roadWidthMultiplier)
    }, [roadNetwork, trackData, roadWidthMultiplier])
    
    useEffect(() => {
        const start = trackData?.points[0] ?? roadNetwork?.[0]?.points[0] ?? { x: 0, y: 0 }
        const car = carState.current
        car.x = start.x
        car.y = start.y
        car.heading = 0
        car.velocity = 0
    }, [trackData, roadNetwork])

    const onTelemetryRef = useRef(onTelemetry)
    useEffect(() => {
        onTelemetryRef.current = onTelemetry
    }, [onTelemetry])


    const onRaceUpdateRef = useRef(onRaceUpdate)
    useEffect(() => {
        onRaceUpdateRef.current = onRaceUpdate
    }, [onRaceUpdate])

    // Roam tasks are read through refs so new tasks never restart the render loop.
    const roamTasksRef = useRef(roamTasks)
    const onTaskCollectedRef = useRef(onTaskCollected)
    useEffect(() => {
        onTaskCollectedRef.current = onTaskCollected
    }, [onTaskCollected])

    // Tracks which pickups this run has already paid out, so each one fires once.
    const collectedIdsRef = useRef(new Set())
    useEffect(() => {
        roamTasksRef.current = roamTasks
        collectedIdsRef.current = new Set()
    }, [roamTasks])

    const npcRef = useRef(null) //Holds NPC
    const raceRef = useRef(null) //Holds race state
    const statsRef = useRef(createRaceStats())
    const otherCarsRef = useRef(otherCars)
    const remoteCarSnapshotsRef = useRef(new Map())
    const onOtherCarCollisionRef = useRef(onOtherCarCollision)
    const collisionCooldownsRef = useRef(new Map())

    useEffect(() => {
        const players = otherCars ?? []
        const snapshotsByPlayer = remoteCarSnapshotsRef.current
        const activePlayerIds = new Set()
        const receivedAt = performance.now()

        otherCarsRef.current = players
        for (const player of players) {
            if (!player || player.id == null || !Number.isFinite(player.x) || !Number.isFinite(player.y)) {
                continue
            }

            activePlayerIds.add(player.id)
            const snapshots = snapshotsByPlayer.get(player.id) ?? []
            if (snapshots[snapshots.length - 1]?.lastSeenAt === player.lastSeenAt) continue

            const recentSnapshots = snapshots.filter(
                (snapshot) => receivedAt - snapshot.receivedAt <= 1000
            )
            recentSnapshots.push({ ...player, receivedAt })
            snapshotsByPlayer.set(player.id, recentSnapshots.slice(-8))
        }

        for (const playerId of snapshotsByPlayer.keys()) {
            if (!activePlayerIds.has(playerId)) snapshotsByPlayer.delete(playerId)
        }
    }, [otherCars])
    useEffect(() => { onOtherCarCollisionRef.current = onOtherCarCollision }, [onOtherCarCollision])
    // Applies the collision impulse received from another multiplayer player.
    useEffect(() => {
        if (!collisionResponse) return
        applyCollisionImpulse( carState.current, collisionResponse.impulseX, collisionResponse.impulseY)
    }, [collisionResponse])

    useEffect(() => {
        statsRef.current = createRaceStats()
        if (!npcEnabled && (!multiplayerEnabled || !multiplayerReady)) { //If race mode is off, clears refs
            npcRef.current = null
            raceRef.current = null
            return
        }

        const path = buildNpcPath(roadNetwork, trackData)
        if (!path || path.length < 2) { //clears if no usable path exists
            npcRef.current = null
            raceRef.current = null
            return
        }
        const npc = npcEnabled ? createNpc(path, { maxSpeed: 24 }) : null
        npcRef.current = npc

        const car = carState.current
        const heading = npc?.heading ?? Math.atan2(path[1].x - path[0].x, -(path[1].y - path[0].y))
        if (multiplayerEnabled) {
            const laneOffset = (multiplayerSlot - 1.5) * 2.5
            car.x = path[0].x + Math.cos(heading) * laneOffset - Math.sin(heading) * START_SIDE_OFFSET_M
            car.y = path[0].y + Math.sin(heading) * laneOffset + Math.cos(heading) * START_SIDE_OFFSET_M
        } else {
            car.x = path[0].x - Math.cos(heading) * START_SIDE_OFFSET_M
            car.y = path[0].y - Math.sin(heading) * START_SIDE_OFFSET_M
        }
        car.heading = heading
        car.velocity = 0

        raceRef.current = {
            path,
            phase: multiplayerEnabled && !raceStartAt ? 'waiting' : 'countdown',
            goTime: raceStartAt
                ? performance.now() + Math.max(0, raceStartAt - Date.now())
                : multiplayerEnabled
                    ? Infinity
                    : performance.now() + COUNTDOWN_MS,
            player: createProgress(),
            npc: npc ? createProgress() : null,
            playerFinished: false,
            npcFinished: false,
            winner: null,
            winnerTime: null,
            finishTimestamp: null,
            signature: '',
        }
    }, [roadNetwork, trackData, npcEnabled, multiplayerEnabled, multiplayerReady, multiplayerSlot, raceStartAt])

    useEffect(() => {
        const canvas = canvasRef.current
        const ctx = canvas.getContext('2d')
        let animationId
        let lastTime = performance.now()

        function resize() {
            const parent = canvas.parentElement
            canvas.width = parent.clientWidth
            canvas.height = parent.clientHeight
        }
        resize()
        window.addEventListener('resize', resize)

        function step(now) {
            const delta = Math.min((now - lastTime) / 1000, 0.05)
            lastTime = now

            const race = raceRef.current
            if (race && race.phase === 'waiting' && now >= race.goTime - COUNTDOWN_MS) {
                race.phase = 'countdown'
            }
            if (race && race.phase === 'countdown' && now >= race.goTime) {
                race.phase = 'racing'
            }

            const input = (race && race.phase !== 'racing') ||
                (multiplayerEnabled && !multiplayerReady)
                ? IDLE_KEYS
                : keys

            const accel = 12
            const maxSpeed = 28 * tireStats.maxSpeedMultiplier
            const drag = 0.98
            const steerSpeed = 1.8 * tireStats.steerMultiplier
            const car = carState.current

            if (input.forward) {
                car.velocity = Math.min(car.velocity + accel * delta, maxSpeed)
            }
            else if (input.back){
                car.velocity = Math.max(car.velocity - accel * delta, -maxSpeed / 2)
            }
            else {
                car.velocity *= drag
            }

            if (Math.abs(car.velocity) > 0.1) {
                const turn = (input.right ? 1 : 0) - (input.left ? 1 : 0)
                car.heading += turn * steerSpeed * delta * Math.sign(car.velocity)
            }

            // grabs current grid of the map
            const roadIndex = roadIndexRef.current
            car.x += Math.sin(car.heading) * car.velocity * delta
            car.y -= Math.cos(car.heading) * car.velocity * delta
            
            const fixed = clampToRoad(roadIndex, car.x, car.y)
            if (fixed.hit) {
                car.x = fixed.x
                car.y = fixed.y
                car.velocity *= 1 - Math.min(1, 4 * delta)
            }

            if (
                race &&
                npcRef.current &&
                race.phase !== 'countdown' &&
                (multiplayerEnabled || Math.abs(car.velocity) > 0.1)
            ) {
                updateNpc(npcRef.current, delta)
            }

            
            // NPC vehicle collision handling.
            if (race && race.phase === 'racing' && npcRef.current) {
                const hitNpc = resolveCarCollision( car, npcRef.current, 2.4 )

            if (hitNpc) {
                if (now - statsRef.current.lastHitAt > 500) {
                    statsRef.current.collisions += 1
                }
                statsRef.current.lastHitAt = now
            }
        }

        // Multiplayer vehicle collision handling.
        if (race && race.phase === 'racing') {
            for (const other of otherCarsRef.current) {
                if (!other || other.id == null || !Number.isFinite(other.x) || !Number.isFinite(other.y)) {
                    continue
                }

                const collision = resolveCarCollision(car, other, 2.4, { applyToB: false })
                if (!collision) continue

                const lastHit = collisionCooldownsRef.current.get(other.id) ?? 0

                if (now - lastHit > 500) {
                    collisionCooldownsRef.current.set(other.id, now)
                    // Send the opposite collision impulse to the other player.
                    onOtherCarCollisionRef.current?.(
                        other.id, { impulseX: collision.impulseX, impulseY: collision.impulseY}
                    )
                    statsRef.current.collisions += 1
                }
            }
        }
            if (race && race.phase === 'racing') {
                const seconds = (now - race.goTime) / 1000

                if (!race.playerFinished) {
                    updateRaceStats(statsRef.current, car, delta)
                    if (updateProgress(race.player, car, race.path)) {
                        race.playerFinished = true
                        race.playerFinishTime = seconds
                    }
                }
                if (race.npc && npcRef.current) {
                    race.npcFinished = updateProgress(race.npc, npcRef.current, race.path)
                }

                if (multiplayerEnabled) {
                    if (race.playerFinished && race.winnerTime == null) {
                        race.winnerTime = race.playerFinishTime
                        race.finishTimestamp = Date.now()
                    }
                    if (race.playerFinished && otherCarsRef.current.every((other) => other.phase === 'finished')) {
                        race.phase = 'finished'
                    }
                } else if (race.playerFinished || race.npcFinished) {
                    race.phase = 'finished'
                    race.winner = race.playerFinished ? 'player' : 'npc'
                    race.winnerTime = seconds
                    race.finishTimestamp = Date.now()
                }
            }

            if (race) {
                const count = race.phase === 'countdown'
                    ? Math.min(3, Math.ceil((race.goTime - now) / 1000))
                    : 0
                const playerProg = routeProgress(race.player, race.path, car)
                const npcProg = race.npc ? routeProgress(race.npc, race.path, npcRef.current) : 0
                const signature = `${race.phase}|${count}|${race.player.nextIndex}|${race.npc?.nextIndex ?? 0}|${Math.floor(playerProg * 300)}|${Math.floor(npcProg * 300)}|${race.playerFinished ? 1 : 0}`
                if (signature !== race.signature) {
                    race.signature = signature
                    const elapsed = race.winnerTime ?? Math.max(0, (now - race.goTime) / 1000)
                    onRaceUpdateRef.current?.({
                        phase: race.phase,
                        count,
                        playerProgress: playerProg,
                        npcProgress: npcProg,
                        winner: race.winner,
                        winnerTime: race.winnerTime,
                        finishTimestamp: race.finishTimestamp,
                        playerFinished: Boolean(race.playerFinished),
                        stats: summarizeStats(statsRef.current, elapsed),
                    })
                }
            }
            
            onTelemetryRef.current?.({
                speedKmh: Math.abs(car.velocity) * 3.6,
                x: car.x,
                y: car.y,
                heading: car.heading,
                velocity: car.velocity,
            })

            // Collect any roam task the car has driven into.
            for (const task of roamTasksRef.current) {
                if (collectedIdsRef.current.has(task.id)) continue

                if (Math.hypot(task.x - car.x, task.y - car.y) <= task.radius) {
                    // Claim it right away so the reward is only requested once,
                    // then hand it back if the payout did not go through.
                    collectedIdsRef.current.add(task.id)

                    Promise.resolve(onTaskCollectedRef.current?.(task)).then((wasPaid) => {
                        if (wasPaid === false) {
                            collectedIdsRef.current.delete(task.id)
                        }
                    })
                }
            }


            ctx.save()
            ctx.fillStyle = '#141619'
            ctx.fillRect(0, 0, canvas.width, canvas.height)

            ctx.translate(canvas.width / 2, canvas.height / 2)
            ctx.scale(PIXELS_PER_METER, PIXELS_PER_METER)
            ctx.translate(-car.x, -car.y)

            if (roadNetwork) {
                drawRoadNetwork(ctx, roadNetwork, roadWidthMultiplier)
            } else if (trackData) {
                drawTrack(ctx, trackData, roadWidthMultiplier)
            }
            if (race) {
                drawFinishLine(ctx, race.path)
            }
            drawRoamTasks(ctx, roamTasksRef.current, collectedIdsRef.current, now)
            if (npcRef.current) {
                drawCar(ctx, npcRef.current)
            }
            const renderedOtherCars = interpolateRemoteCars(
                otherCarsRef.current,
                remoteCarSnapshotsRef.current,
                now - REMOTE_INTERPOLATION_DELAY_MS
            )
            for (const other of renderedOtherCars) {
                if (other && Number.isFinite(other.x) && Number.isFinite(other.y)) {
                    drawCar(ctx, { ...other, color: other.color || '#58d6ff' })
                }
            }
            drawCar(ctx, car)

            if (race) {
                const places = racePlacesRef.current
                if (npcRef.current) drawCarLabel(ctx, npcRef.current, 'Rival', places.npc)
                for (const other of renderedOtherCars) {
                    if (other && Number.isFinite(other.x) && Number.isFinite(other.y)) {
                        drawCarLabel(ctx, { ...other, color: other.color || '#58d6ff' }, other.name || 'Racer', places[other.id])
                    }
                }
                drawCarLabel(ctx, car, null, places.you)
            }

            // Screen-space arrows stay visible even when opponents are outside the viewport.
            if (race && race.phase !== 'finished') {
                const targets = []
                for (const other of renderedOtherCars) {
                    if (other && Number.isFinite(other.x) && Number.isFinite(other.y)) {
                        targets.push({ ...other, label: other.name || 'Player', color: other.color || '#58d6ff' })
                    }
                }
                drawNavigationMarkers(ctx, canvas, car, targets, PIXELS_PER_METER)

                if (race && race.phase !== 'finished') {
                    const racers = [
                        ...(npcRef.current ? [{ x: npcRef.current.x, y: npcRef.current.y, color: npcRef.current.color }] : []),
                        ...renderedOtherCars
                            .filter((other) => other && Number.isFinite(other.x) && Number.isFinite(other.y))
                            .map((other) => ({ x: other.x, y: other.y, color: other.color || '#58d6ff' })),
                        { x: car.x, y: car.y, color: car.color, isYou: true },
                    ]
                    drawMiniMap(ctx, canvas, race.path, racers, roadNetwork)
                }
            }

            ctx.restore()
            animationId = requestAnimationFrame(step)
        }
        animationId = requestAnimationFrame(step)

        return () => {
            cancelAnimationFrame(animationId)
            window.removeEventListener('resize',resize)
        }

    },[trackData, roadNetwork, roadWidthMultiplier, multiplayerEnabled, multiplayerReady, tireStats.maxSpeedMultiplier, tireStats.steerMultiplier])
    
    return <canvas ref={canvasRef} style={{ display: 'block', width: '100%', height: '100%' }} />
}

export default RaceCanvas