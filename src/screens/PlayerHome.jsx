import './GuestSessionPrompt.css'
import {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import RaceCanvas from '../components/race/RaceCanvas'
import WeatherPanel from '../components/race/WeatherPanel'
import WeatherEffects from '../components/race/WeatherEffects'
import HowToPlay from '../components/HowToPlay'
import { CAR_COLORS } from '../data/carColors'
import trackData from '../data/trackData'
import { geocodePlace, fetchRoadNetwork, buildRoadNetwork } from '../data/osmService'
import { generateRoamTasks } from '../data/roamTasks'
import { fetchCurrentWeather } from '../data/weatherService'
import { TIRE_STATS } from '../data/tireStats'
import { supabase } from '../lib/supabaseClient'
import {
  loadAudioSettings,
  saveAudioSettings,
  startBackground,
  stopBackground,
  playCollectSound,
  bindAudioUnlock,
} from '../audio/gameAudio'
import '../components/race/WeatherPanel.css'
import '../components/race/WeatherEffects.css'
import './RoamHud.css'
import './RaceHud.css'
import RaceResults from '../components/race/RaceResults'
import { buildLeaderboard } from '../data/buildLeaderboard'
import { ordinal } from '../components/race/render/drawCar'

function getRaceStartTimestamp() {
  return Date.now() + 15000
}

// const MULTIPLAYER_CAR_COLORS = [
//   ...CAR_COLORS.map((color) => color.hex),
//   '#ffd23f',
// ]

function PlayerHome({ onBack, mode = 'roam', isGuest = false, onCreateAccount, onGuestContinue, onUnclaimedChange, multiplayerLobby = null, playerName = 'Racer' }) {
  const isRace = mode === 'race'

  const [speedKmh, setSpeedKmh] = useState(0)
  const [carColorHex, setCarColorHex] = useState(CAR_COLORS[0].hex)
  const [showSettings, setShowSettings] = useState(false)
  const [musicEnabled, setMusicEnabled] = useState(() => loadAudioSettings().musicEnabled)
  const [sfxEnabled, setSfxEnabled] = useState(() => loadAudioSettings().sfxEnabled)
  const [musicVolume, setMusicVolume] = useState(() => loadAudioSettings().musicVolume)
  const [showWeather, setShowWeather] = useState(false)
  const[locationQuery, setLocationQuery] = useState('')
  const[roadNetwork, setRoadNetwork] = useState(null)
  const[isLoadingMap, setLoadingMap] = useState(false)
  const[mapError, setMapError] = useState(null)
  const [raceInfo, setRaceInfo] = useState(null)
  const [raceRun, setRaceRun] = useState(0)
  const [raceStartAt, setRaceStartAt] = useState(null)
  const [otherCars, setOtherCars] = useState([])
  const [multiplayerError, setMultiplayerError] = useState('')
  const [isMultiplayerMapReady, setIsMultiplayerMapReady] = useState(true)
  const [multiplayerSlot, setMultiplayerSlot] = useState(0)
  const [collisionResponse, setCollisionResponse] = useState(null)
  
  // each player uses the car color saved in their own profile; this applies for both single and multi player races
  const raceCarColor = carColorHex
  const leaderboard = useMemo(
    () => raceInfo
      ? buildLeaderboard({
          raceInfo,
          otherCars,
          playerName,
          isMultiplayer: Boolean(multiplayerLobby),
        })
      : [],
    [raceInfo, otherCars, playerName, multiplayerLobby]
  )
  const channelRef = useRef(null)
  const channelReadyRef = useRef(false)
  const mapSelectionRef = useRef(null)
  const raceClockIntervalRef = useRef(null)
  const loadLocationAtRef = useRef(null)
  const lastPlayerBroadcastRef = useRef(0)
  const lastMapKeyRef = useRef(null)
  const userIdRef = useRef(null)
  const loadedMapKeyRef = useRef(null)
  const readyIdsRef = useRef(new Set())
  const recordedMultiplayerRaceIdsRef = useRef(new Set())
  const readyTimeoutRef = useRef(null)
  const raceStartAtRef = useRef(null)
  useEffect(() => { raceStartAtRef.current = raceStartAt }, [raceStartAt])

  const racePlaces = useMemo(
    () => Object.fromEntries(leaderboard.map((entry) => [entry.id, entry.place])),
    [leaderboard]
  )
  const myPlace = racePlaces.you

  useEffect(() => {
    if (
      !multiplayerLobby?.id ||
      raceInfo?.phase !== 'finished' ||
      !raceInfo.playerFinished
    ) return

    const lobbyId = multiplayerLobby.id
    if (recordedMultiplayerRaceIdsRef.current.has(lobbyId)) return
    recordedMultiplayerRaceIdsRef.current.add(lobbyId)

    const isWinner = Boolean(multiplayerLobby.players?.length > 1 && myPlace === 1)
    supabase.rpc('record_multiplayer_race', {
      requested_lobby_id: lobbyId,
      requested_is_winner: isWinner,
    }).then(({ data, error }) => {
      if (error) {
        recordedMultiplayerRaceIdsRef.current.delete(lobbyId)
        setMultiplayerError(`Could not record multiplayer quest progress: ${error.message}`)
        return
      }

      if (
        data?.pending_daily_quest_reward > 0 ||
        data?.pending_weekly_quest_reward > 0
      ) {
        onUnclaimedChange?.(true)
      }
    }).catch((error) => {
      recordedMultiplayerRaceIdsRef.current.delete(lobbyId)
      setMultiplayerError(`Could not record multiplayer quest progress: ${error.message}`)
    })
  }, [multiplayerLobby?.id, multiplayerLobby?.players?.length, myPlace, onUnclaimedChange, raceInfo?.phase, raceInfo?.playerFinished])

  // Controls the guest end-of-session prompt.
  const [showGuestFinishPrompt, setShowGuestFinishPrompt] = useState(false)
  const shouldShowGuestFinishPrompt =
    showGuestFinishPrompt || (isGuest && isRace && raceInfo?.phase === 'finished')

  // Displays any error from resetting the guest progress.
  const [guestFinishError, setGuestFinishError] = useState('')

  // Reset the temporary guest progress, then return to the pathway selector. Display an error if the reset fails.
  async function handleContinueAsGuest() {
    setGuestFinishError('')

    try {
      await onGuestContinue()
    } catch (error) {
      setGuestFinishError(
        error.message || 'Could not reset guest progress.'
      )
    }
  }

  // Stores the current weather for the selected destination.
  const [weather, setWeather] = useState(null)

  // Stores the readable location name shown in the weather panel.
  const [weatherLocation, setWeatherLocation] = useState('')

  // Shows a weather loading state while the API request runs.
  const [isLoadingWeather, setIsLoadingWeather] = useState(false)

  // Stores a weather-specific error without preventing the map from loading.
  const [weatherError, setWeatherError] = useState(null)

  // Roam pathway state.
  const [completedTaskIds, setCompletedTaskIds] = useState([])
  const [walletBalance, setWalletBalance] = useState(null)
  const [taskError, setTaskError] = useState(null)
  const [toast, setToast] = useState(null)
  const toastTimerRef = useRef(null)

  // Tires the player currently owns.
const [ownedTires, setOwnedTires] = useState(['soft'])

// Currently selected tire.
const [selectedTire, setSelectedTire] = useState('soft')

// Used to disable a tire button while a purchase is processing.
const [purchasingTireId, setPurchasingTireId] = useState(null)

// Displays tire-related errors in the race screen.
const [tireError, setTireError] = useState(null)

  useEffect(() => {
    bindAudioUnlock()
    startBackground(isRace ? 'race' : 'roam')
    return () => stopBackground()
  }, [isRace])

  // Show the player's current SpeedBucks so rewards can be seen landing.
  useEffect(() => {
    let isMounted = true

    async function loadBalance() {
      const { data: authData } = await supabase.auth.getUser()

      if (!authData?.user) {
        return
      }

      const { data: ownedTireRows } = await supabase
        .from('user_tires')
        .select('tire_id')
        .eq('user_id', authData.user.id)

      if (isMounted && ownedTireRows) {
        setOwnedTires(
          ownedTireRows.map((row) => row.tire_id)
        )
      }

      const { data } = await supabase
        .from('profiles')
        .select('speed_bucks, car_color_id, selected_tire_id')
        .eq('user_id', authData.user.id)
        .single()

      if (isMounted && data) {
        setWalletBalance(data.speed_bucks)

        setCarColorHex(
          CAR_COLORS.find(
            (color) => color.id === data.car_color_id
          )?.hex ?? CAR_COLORS[0].hex
        )

        // Load the tire currently selected by the player.
        setSelectedTire(
          data.selected_tire_id || 'soft'
        )
      }
    }

    loadBalance()

    return () => {
      isMounted = false
    }
  }, [])

// SELECT AN OWNED TIRE:
// This calls the server-side select_tire() function instead of changing selected_tire_id directly on the client.
async function selectTire(tireId) {

  // Don't allow a locked/unowned tire to be selected.
  if (!ownedTires.includes(tireId)) {
    return
  }

  setTireError(null)

  const { data, error } = await supabase.rpc(
    'select_tire',
    {
      requested_tire_id: tireId,
    }
  )

  if (error) {
    setTireError(error.message)
    return
  }

  // Update the selected tire immediately.
  setSelectedTire(data.selected_tire_id)
}

// BUY A TIRE:
// The actual purchase is performed by Supabase.
// The client never subtracts SpeedBucks itself.
// purchase_tire() handles:
//   - ownership
//   - price
//   - SpeedBucks balance
//   - adding the tire to user_tires
//   - selecting the purchased tire
async function buyTire(tire) {

  setTireError(null)

  setPurchasingTireId(tire.id)

  try {

    const { data, error } = await supabase.rpc(
      'purchase_tire',
      {
        requested_tire_id: tire.id,
      }
    )

    // Supabase rejected the purchase.
    if (error) {
      setTireError(error.message)
      return
    }

    // The RPC returns the updated profile.
    setWalletBalance(data.speed_bucks)

    // purchase_tire automatically selects the newly purchased tire.
    setSelectedTire(data.selected_tire_id)

    // Add the new tire to the local React state.
    setOwnedTires((currentTires) => {
      if (currentTires.includes(tire.id)) {
        return currentTires
      }

      return [...currentTires, tire.id]
    })

  } finally {
    setPurchasingTireId(null)
  }
}

  // Lay out a fresh set of tasks whenever a new map loads.
  const roamTasks = useMemo(() => {
    if (isRace) {
      return []
    }

    return generateRoamTasks(roadNetwork, roadNetwork ? undefined : trackData)
  }, [roadNetwork, isRace])

  // A new set of tasks means nothing is completed yet.
  const [tasksAtLastReset, setTasksAtLastReset] = useState(roamTasks)
  if (tasksAtLastReset !== roamTasks) {
    setTasksAtLastReset(roamTasks)
    setCompletedTaskIds([])
    setTaskError(null)
  }

  // The map holds several pickups of each type, but the list shows one row per
  // type with a running count instead of repeating the same name.
  const taskSummary = useMemo(() => {
    const byKind = new Map()

    roamTasks.forEach((task) => {
      const entry = byKind.get(task.kind) ?? {
        kind: task.kind,
        label: task.label,
        icon: task.icon,
        reward: task.reward,
        total: 0,
        collected: 0,
      }

      entry.total += 1

      if (completedTaskIds.includes(task.id)) {
        entry.collected += 1
      }

      byKind.set(task.kind, entry)
    })

    return [...byKind.values()]
  }, [roamTasks, completedTaskIds])

  // Clear the pending toast timer if the player leaves mid-drive.
  useEffect(() => {
    return () => clearTimeout(toastTimerRef.current)
  }, [])

  // Pay the player for a task they just drove into.
  // Returns false when the payout failed, so the task can be collected again.
  async function collectTask(task) {
    playCollectSound()
    setCompletedTaskIds((currentIds) => [...currentIds, task.id])

    const { data, error } = await supabase.rpc('award_roam_task', {
      requested_task_type_id: task.kind,
    })

    if (error) {
      setTaskError(error.message)

      // Put the task back so the player is not charged for our failure.
      setCompletedTaskIds((currentIds) => currentIds.filter((id) => id !== task.id))
      return false
    }

    setTaskError(null)
    setWalletBalance(data.speed_bucks)

    setToast(`${task.label}  +${task.reward} SpeedBucks`)
    clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 2200)

    return true
  }


function announceMapReady(mapKey) {
  const myId = userIdRef.current
  if (!myId) return
  if (multiplayerLobby.is_host) {
    readyIdsRef.current.add(myId)
    checkAllReady()
  } else if (channelReadyRef.current) {
    channelRef.current.send({
      type: 'broadcast',
      event: 'map-ready',
      payload: { id: myId, key: mapKey },
    })
  }
}

async function applyMapLocation(origin, label, announceToLobby = false) {
  if (multiplayerLobby) {
    setIsMultiplayerMapReady(false)
    setRaceInfo(null)
    loadedMapKeyRef.current = null
  }
  if (announceToLobby) {
    readyIdsRef.current = new Set()
    raceStartAtRef.current = null
    setRaceStartAt(null)
    window.clearTimeout(readyTimeoutRef.current)
    if (raceClockIntervalRef.current) {
      window.clearInterval(raceClockIntervalRef.current)
      raceClockIntervalRef.current = null
    }
  }
  setLoadingMap(true)
  setMapError(null)
  setWeather(null)
  setWeatherLocation('')
  setWeatherError(null)
  setIsLoadingWeather(true)

  try {
    const elements = await fetchRoadNetwork(origin.lat, origin.lon, 1200)
    const network = buildRoadNetwork(elements, origin.lat, origin.lon)
    if (network.length === 0) {
      throw new Error('No drivable roads were found near that U.S. location.')
    }
    setRoadNetwork(network)
    if (!multiplayerLobby) {
      setRaceInfo(null)
      setRaceRun((run) => run + 1)
    }
    if (multiplayerLobby) setIsMultiplayerMapReady(true)
    setLoadingMap(false)

    const mapKey = `${origin.lat},${origin.lon}`
    const selection = {
      lat: origin.lat,
      lon: origin.lon,
      name: origin.name ?? label,
      key: mapKey,
    }
    mapSelectionRef.current = selection

    if (multiplayerLobby) {
      loadedMapKeyRef.current = mapKey
      if (announceToLobby && channelReadyRef.current) {
        try {
          const status = await channelRef.current.send({
            type: 'broadcast',
            event: 'map-selection',
            payload: selection,
          })
          if (status !== 'ok') setMultiplayerError(`Could not share the map with racers (${status}).`)
        } catch (error) {
          setMultiplayerError(`Could not share the map with racers: ${error.message}`)
        }
        readyTimeoutRef.current = window.setTimeout(startRaceClock, 45000)
      }
      announceMapReady(mapKey)
    }

    try {
      const currentWeather = await fetchCurrentWeather(origin.lat, origin.lon)
      setWeather(currentWeather)
      setWeatherLocation(selection.name)
      setWeatherError(null)
    } catch (weatherErr) {
      setWeather(null)
      setWeatherError(weatherErr.message)
    }
  } catch (error) {
    setMapError(error.message)
    setRoadNetwork(null)
  } finally {
    setLoadingMap(false)
    setIsLoadingWeather(false)
  }
}

  

  async function loadLocation(query) {
    setLoadingMap(true)
    setMapError(null)

    try {
      const origin = await geocodePlace(query)
      await applyMapLocation(origin, query, Boolean(multiplayerLobby?.is_host))
    } catch (error) {
      setMapError(error.message)
      setRoadNetwork(null)
      setLoadingMap(false)
    }
  }

  const broadcastRaceClock = useCallback((startAt) => {
    if (!channelReadyRef.current) return
    if (raceClockIntervalRef.current) {
      window.clearInterval(raceClockIntervalRef.current)
    }

    const publish = () => {
      channelRef.current?.send({
        type: 'broadcast',
        event: 'race-clock',
        payload: { startAt },
      }).then((status) => {
        if (status !== 'ok') setMultiplayerError(`Could not synchronize the race start (${status}).`)
      }).catch((error) => {
        setMultiplayerError(`Could not synchronize the race start: ${error.message}`)
      })
    }

    publish()
    raceClockIntervalRef.current = window.setInterval(() => {
      if (Date.now() >= startAt) {
        window.clearInterval(raceClockIntervalRef.current)
        raceClockIntervalRef.current = null
        return
      }
      publish()
    }, 1000)
  }, [])

const startRaceClock = useCallback(() => {
  window.clearTimeout(readyTimeoutRef.current)
  if (raceStartAtRef.current) return
  const startAt = Date.now() + 5000   // 5s: a short buffer plus the 3s countdown
  raceStartAtRef.current = startAt
  setRaceStartAt(startAt)
  broadcastRaceClock(startAt)
}, [broadcastRaceClock])

const checkAllReady = useCallback(() => {
  if (!multiplayerLobby?.is_host || raceStartAtRef.current) return
  const everyone = multiplayerLobby.players.map((player) => player.id)
  if (everyone.every((id) => readyIdsRef.current.has(id))) startRaceClock()
}, [multiplayerLobby, startRaceClock])

  useEffect(() => {
    loadLocationAtRef.current = (selection) =>
      applyMapLocation(selection, selection.name, false)
  })

  useEffect(() => {
    if (!multiplayerLobby?.id) {
      return undefined
    }

    let active = true
    let channel
    let mapRequestId = null

    async function connectToRace() {
      const { data, error } = await supabase.auth.getUser()
      if (error) {
        setMultiplayerError(`Could not identify your racer: ${error.message}`)
        return
      }
      if (!data.user || !active) {
        setMultiplayerError('Sign in again to join this multiplayer race.')
        return
      }

      userIdRef.current = data.user.id

      const playerIndex = multiplayerLobby.players.findIndex((player) => player.id === data.user.id)
      setMultiplayerSlot(Math.max(0, playerIndex))
      channel = supabase.channel(`race:${multiplayerLobby.id}`, {
        config: {
          broadcast: { self: false },
          presence: { key: data.user.id },
        },
      })
      channelRef.current = channel

      channel
        .on('broadcast', { event: 'player-state' }, ({ payload }) => {
          if (!payload || payload.id === data.user.id || !Number.isFinite(payload.x) || !Number.isFinite(payload.y)) return
          const remotePlayer = {
            ...payload,
            lastSeenAt: Date.now(),
          }
          setOtherCars((players) => [
            ...players.filter((player) => player.id !== remotePlayer.id),
            remotePlayer,
          ])
        })
        .on('broadcast', { event: 'map-selection' }, ({ payload }) => {
          if (
            multiplayerLobby.is_host ||
            !Number.isFinite(payload?.lat) ||
            !Number.isFinite(payload?.lon)
          ) return
          const key = `${payload.lat},${payload.lon}`
          if (lastMapKeyRef.current === key) return
          lastMapKeyRef.current = key
          raceStartAtRef.current = null
          setRaceStartAt(null)
          setIsMultiplayerMapReady(false)
          loadLocationAtRef.current?.(payload)
        })
        .on('broadcast', { event: 'map-ready' }, ({ payload }) => {
          if (!multiplayerLobby.is_host || payload?.key !== mapSelectionRef.current?.key) return
          readyIdsRef.current.add(payload.id)
          checkAllReady()
        })
        .on('broadcast', { event: 'map-request' }, () => {
          if (!multiplayerLobby.is_host || !mapSelectionRef.current) return
          channel.send({
            type: 'broadcast',
            event: 'map-selection',
            payload: mapSelectionRef.current,
          })
        })
        .on('broadcast', { event: 'race-clock' }, ({ payload }) => {
          if (!Number.isFinite(payload?.startAt)) return
          setRaceStartAt(payload.startAt)
        })
        .on('broadcast', { event: 'car-collision' }, ({ payload }) => {
          if (
            payload?.targetId === data.user.id &&
            Number.isFinite(payload.impulseX) &&
            Number.isFinite(payload.impulseY)
          ) {
            setCollisionResponse({
              impulseX: payload.impulseX,
              impulseY: payload.impulseY,
              receivedAt: Date.now(),
            })
          }
        })
        .subscribe(async (status) => {
          if (!active) return
          if (status === 'SUBSCRIBED') {
            channelReadyRef.current = true
            const presenceStatus = await channel.track({
              id: data.user.id,
              name: playerName,
            })
            if (presenceStatus !== 'ok') {
              setMultiplayerError(`Could not join the race channel (${presenceStatus}).`)
              return
            }
            setMultiplayerError('')
            
            if (!multiplayerLobby.is_host) {
              const heartbeat = () => {
                if (!lastMapKeyRef.current) {
                  channel.send({ type: 'broadcast', event: 'map-request', payload: {} })
                } else if (
                  loadedMapKeyRef.current === lastMapKeyRef.current &&
                  !raceStartAtRef.current
                ) {
                  channel.send({
                    type: 'broadcast',
                    event: 'map-ready',
                    payload: { id: data.user.id, key: lastMapKeyRef.current },
                  })
                }
              }
              heartbeat()
              mapRequestId = window.setInterval(heartbeat, 2000)
            }

            if (multiplayerLobby.is_host && mapSelectionRef.current) {
              try {
                const mapStatus = await channel.send({
                  type: 'broadcast',
                  event: 'map-selection',
                  payload: mapSelectionRef.current,
                })
                if (mapStatus !== 'ok') setMultiplayerError(`Could not share the map with racers (${mapStatus}).`)
              } catch (error) {
                setMultiplayerError(`Could not share the map with racers: ${error.message}`)
              }
            }
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setMultiplayerError(`Multiplayer connection ${status === 'TIMED_OUT' ? 'timed out' : 'failed'}.`)
          }
        })
    }

    connectToRace().catch((error) => {
      if (active) setMultiplayerError(`Could not connect to the multiplayer race: ${error.message}`)
    })
    const cleanupInterval = window.setInterval(() => {
      const cutoff = Date.now() - 5000
      setOtherCars((players) => players.filter((player) => player.lastSeenAt > cutoff))
    }, 2000)

    return () => {
      active = false
      channelReadyRef.current = false
      channelRef.current = null
      window.clearInterval(cleanupInterval)
      if (raceClockIntervalRef.current) {
        window.clearInterval(raceClockIntervalRef.current)
        raceClockIntervalRef.current = null
      }
      if (channel) supabase.removeChannel(channel)
      if (mapRequestId) window.clearInterval(mapRequestId)
      window.clearTimeout(readyTimeoutRef.current)
    }
  }, [broadcastRaceClock, multiplayerLobby?.id, multiplayerLobby?.is_host, multiplayerLobby?.players, playerName, checkAllReady])

  function handleTelemetry(telemetry) {
    setSpeedKmh(telemetry.speedKmh)
    if (!multiplayerLobby?.id || !channelReadyRef.current) return

    const now = Date.now()
    if (now - lastPlayerBroadcastRef.current < 120) return
    lastPlayerBroadcastRef.current = now

    channelRef.current.send({
      type: 'broadcast',
      event: 'player-state',
      payload: {
        id: userIdRef.current,
        name: playerName,
        color: raceCarColor,
        x: telemetry.x,
        y: telemetry.y,
        heading: telemetry.heading,
        velocity: telemetry.velocity,
        progress: raceInfo?.playerProgress ?? 0,
        phase: raceInfo?.playerFinished ? 'finished' : (raceInfo?.phase ?? 'countdown'),
        finishTimestamp: raceInfo?.finishTimestamp ?? null,
        raceTime: raceInfo?.winnerTime ?? null,
        updatedAt: now,
      },
    }).then((status) => {
      if (status !== 'ok') setMultiplayerError(`Could not sync your racer (${status}).`)
    }).catch((error) => {
      setMultiplayerError(`Could not sync your racer: ${error.message}`)
    })
  }

  function reportCarCollision(targetId, collisionImpulse) {
    if (
      !channelReadyRef.current ||
      !collisionImpulse ||
      !Number.isFinite(collisionImpulse.x) ||
      !Number.isFinite(collisionImpulse.y)
    ) return

    channelRef.current.send({
      type: 'broadcast',
      event: 'car-collision',
      payload: {
        targetId,
        impulseX: collisionImpulse.x,
        impulseY: collisionImpulse.y,
      },
    }).then((status) => {
      if (status !== 'ok') setMultiplayerError(`Could not sync the collision (${status}).`)
    }).catch((error) => {
      setMultiplayerError(`Could not sync the collision: ${error.message}`)
    })
  }

    function handleLocationSubmit(event) {
      event.preventDefault()
      if(locationQuery.trim()) {
        loadLocation(locationQuery.trim())
      }
      document.activeElement?.blur()
    }


  return (
    <main className="blank-page" style={{ padding: 0, position: 'relative', overflow: 'hidden', height: '100vh' }}>

      <div className="settings-popover">
        <div className="game-panel-controls">
          {isRace && (
            <button
              type="button"
              className="game-panel-toggle weather-toggle-button"
              onClick={() => {
                setShowSettings(false)
                setShowWeather((isOpen) => !isOpen)
              }}
              aria-label={showWeather ? 'Hide current weather' : 'Show current weather'}
              aria-expanded={showWeather}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6.5 19h11a4.5 4.5 0 0 0 .4-9 6 6 0 0 0-11.7 1.5A3.8 3.8 0 0 0 6.5 19Z" />
              </svg>
            </button>
          )}
          <button
            type="button"
            className="game-panel-toggle settings-button"
            onClick={() => {
              setShowWeather(false)
              setShowSettings((isOpen) => !isOpen)
            }}
            aria-label={showSettings ? 'Close settings' : 'Open settings'}
            aria-expanded={showSettings}
          >
            <span aria-hidden="true">⚙</span>
          </button>
        </div>

        {showSettings && (
          <aside className="settings-menu" aria-label="Game settings">
            <div className="settings-menu-header">
              <h2>Settings</h2>
              <button
                type="button"
                className="settings-close-button"
                onClick={() => setShowSettings(false)}
                aria-label="Close settings"
              >
                ×
              </button>
            </div>

            <label className="audio-toggle">
              <span>
                <strong>Background music</strong>
                <small>{isRace ? 'Upbeat race mix' : 'Casual roam mix'}</small>
              </span>
              <input
                type="checkbox"
                checked={musicEnabled}
                onChange={(event) => {
                  const enabled = event.target.checked
                  setMusicEnabled(enabled)
                  saveAudioSettings({ musicEnabled: enabled })
                }}
                aria-label="Toggle background music"
              />
            </label>
            <label className="volume-setting" htmlFor="music-volume">
              <span>
                <strong>Music volume</strong>
              </span>
              <output htmlFor="music-volume">{musicVolume}%</output>
            </label>
            <input
              id="music-volume"
              className="volume-slider"
              type="range"
              min="0"
              max="100"
              value={musicVolume}
              disabled={!musicEnabled}
              onChange={(event) => {
                const volume = Number(event.target.value)
                setMusicVolume(volume)
                saveAudioSettings({ musicVolume: volume })
              }}
              aria-label="Game music volume"
            />
            <label className="audio-toggle">
              <span>
                <strong>Sound effects</strong>
                <small>Plays when something is collected.</small>
              </span>
              <input
                type="checkbox"
                checked={sfxEnabled}
                onChange={(event) => {
                  const enabled = event.target.checked
                  setSfxEnabled(enabled)
                  saveAudioSettings({ sfxEnabled: enabled })
                }}
                aria-label="Toggle collection sound effects"
              />
            </label>

            <HowToPlay onOpen={() => setShowSettings(false)} />

            <button type="button" className="settings-home-button" onClick={() => {
                if (isGuest) {
                  // Ending a guest Roam session opens the reward decision.
                  setShowSettings(false)
                  setShowGuestFinishPrompt(true)
                } else {
                  onBack()
                }
              }}>
              Back to home
            </button>
          </aside>
        )}
      </div>

      {/* CURRENT WEATHER:
    The weather panel only appears in Race mode because
    weather affects the racing/car setup experience.*/}

      {isRace && showWeather && isLoadingWeather && (
        <aside
          className="weather-panel"
          aria-label="Loading current weather"
        >
          <p className="weather-eyebrow">
            CURRENT WEATHER
          </p>

          <p>
            Loading weather...
          </p>
        </aside>
      )}

      {isRace && showWeather && !isLoadingWeather && weatherError && (
        <aside
          className="weather-panel"
          aria-label="Weather error"
        >
          <p className="weather-eyebrow">
            WEATHER ERROR
          </p>

          <p>
            {weatherError}
          </p>
        </aside>
      )}

      {isRace && showWeather && !isLoadingWeather && weather && (
        <WeatherPanel
          weather={weather}
          locationName={weatherLocation}

          selectedTire={selectedTire}

          ownedTires={ownedTires}

          speedBucks={walletBalance ?? 0}

          onSelectTire={selectTire}

          onBuyTire={buyTire}

          purchasingTireId={purchasingTireId}

          // connecting this to TireSelector.
          onChangeSpecs={(recommendedTire) => {
            console.log(
              'Recommended tire:',
              recommendedTire
            )
          }}
        />
      )}

      {/* Shows which pathway the player chose back in the garage. */}
      <div
        style={{
          position: 'absolute',
          top: 16,
          left: 16,
          zIndex: 10,
          color: isRace ? '#ff5a4a' : '#ffd23f',
          fontFamily: 'sans-serif',
          fontSize: 12,
          fontWeight: 800,
          letterSpacing: 1,
          textTransform: 'uppercase',
          background: 'rgba(0,0,0,0.5)',
          border: `1px solid ${isRace ? '#ff5a4a' : '#ffd23f'}`,
          padding: '6px 12px',
          borderRadius: 4,
        }}
      >
        {isRace ? '🏁 Race' : '🧭 Roam'}
      </div>

      <div
        style={{
          position: 'absolute',
          top: 16,
          right: 106,
          zIndex: 10,
          color: '#fff',
          fontFamily: 'sans-serif',
          fontSize: 14,
          background: 'rgba(0,0,0,0.5)',
          padding: '6px 12px',
          borderRadius: 4,
        }}
      >
        {Math.round(speedKmh)} km/h
      </div>

      {isRace && raceInfo && raceInfo.phase !== 'countdown' && myPlace && (
        <div style={{
          position: 'absolute', top: 16, right: 190, zIndex: 10,
          color: '#ffd23f', background: 'rgba(0,0,0,0.5)',
          padding: '4px 12px', borderRadius: 4,
          fontFamily: 'var(--display)', fontSize: 20, fontWeight: 900,
        }}>
          {ordinal(myPlace)} <small style={{ fontSize: 11, color: '#fff' }}>/ {leaderboard.length}</small>
        </div>
      )}

      {isRace && multiplayerLobby && raceInfo?.playerFinished && raceInfo.phase !== 'finished' && (
        <div style={{
          position: 'absolute', top: 70, left: '50%', transform: 'translateX(-50%)',
          zIndex: 12, textAlign: 'center', padding: '14px 28px', borderRadius: 4,
          background: 'rgba(15,17,21,0.95)', border: '1px solid #ffd23f',
        }}>
          <div style={{ color: '#ffd23f', fontFamily: 'var(--display)', fontSize: 26, fontWeight: 900 }}>
            {myPlace === 1 ? 'YOU WIN!' : `YOU FINISHED ${ordinal(myPlace)}`}
          </div>
          <div style={{ color: '#fff', fontSize: 12, marginTop: 6 }}>
            Keep roaming. Results appear when everyone finishes.
          </div>
        </div>
      )}
      <form
        onSubmit={handleLocationSubmit}
        style={{position:'absolute', top: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 10}}
      >
        <input
          type="text"
          value={locationQuery}
          onChange={(e) => setLocationQuery(e.target.value)}
          placeholder={multiplayerLobby && !multiplayerLobby.is_host
            ? 'Waiting for host to choose a map'
            : 'Search a place'}
          disabled={Boolean(multiplayerLobby && !multiplayerLobby.is_host)}
          style={{padding: '8px 12px', width:200}}
        />
        <button type="submit" disabled={isLoadingMap || Boolean(multiplayerLobby && !multiplayerLobby.is_host)}>
          {isLoadingMap ? 'Loading...' : 'Go!'}
        </button>
      </form>

      {(mapError || multiplayerError) && (
        <div style={{ position: 'absolute', top: 60, left: '50%', transform: 'translateX(-50%)', zIndex: 10, color: '#ff6b6b' }} role="alert">
          {mapError || multiplayerError}
        </div>
      )}
      <small
        style={{
          position: 'absolute',
          bottom: 8,
          right: 12,
          zIndex: 10,
          color: '#fff',
          fontFamily: 'sans-serif',
          fontSize: 11,
          textShadow: '0 1px 3px #000',
        }}
      >
        © OpenStreetMap contributors
      </small>
      {/* Task list and payout popup, roam pathway only. */}
      {!isRace && (
        <aside className="roam-hud" aria-label="Roam tasks">
          <div className="roam-hud-header">
            <strong>Tasks</strong>
            <span className="roam-hud-earned">
              ${walletBalance ?? '—'}
            </span>
          </div>

          {roamTasks.length === 0 ? (
            <p className="roam-hud-empty">
              Search a place above to load a map full of tasks.
            </p>
          ) : (
            <div className="roam-hud-list">
              {taskSummary.map((entry) => {
                const isDone = entry.collected === entry.total

                return (
                  <div
                    key={entry.kind}
                    className={isDone ? 'roam-hud-item is-done' : 'roam-hud-item'}
                  >
                    <span aria-hidden="true">{entry.icon}</span>
                    <span className="roam-hud-item-label">{entry.label}</span>
                    <span className="roam-hud-item-count">
                      {entry.collected}/{entry.total}
                    </span>
                    <span className="roam-hud-item-reward">+{entry.reward}</span>
                  </div>
                )
              })}
            </div>
          )}

          {taskError && (
            <p className="roam-hud-error" role="alert">
              {taskError}
            </p>
          )}
        </aside>
      )}

      {tireError && (
        <div
          className="race-tire-error"
          role="alert"
        >
          {tireError}
        </div>
      )}

      {toast && (
        <div className="roam-toast" role="status">
          {toast}
        </div>
      )}

      {isRace && raceInfo && (
        <aside className="race-hud" aria-label="Race status">
          {multiplayerLobby && (
            <div className="race-hud-row">
              <span>RACERS</span>
              <strong>{otherCars.length + 1}/4</strong>
            </div>
          )}
          {leaderboard.map((entry) => (
            <div className="race-hud-row" key={entry.id}>
              <span>{entry.place}. {entry.name}</span>
              <strong>
                {entry.finished
                  ? 'GOAL'
                  : `${Math.floor(entry.progress * 100)}% to goal`}
              </strong>
            </div>
          ))}
        </aside>
      )}

      {isRace && raceInfo?.phase === 'countdown' && (
        <div className="race-countdown" aria-live="assertive">
          {raceInfo.count}
        </div>
      )}

      {isRace && raceInfo?.phase === 'finished' && !shouldShowGuestFinishPrompt && (
        <RaceResults
          leaderboard={leaderboard}
          stats={raceInfo.stats}
          isMultiplayer={Boolean(multiplayerLobby)}
          onRaceAgain={multiplayerLobby ? null : () => {
            setRaceInfo(null)
            setRaceRun((run) => run + 1)
          }}
          onExit={onBack}
        />
      )}

      {isRace && multiplayerLobby && !raceStartAt && (
        <div style={{
          position: 'absolute', top: '40%', left: '50%', transform: 'translateX(-50%)',
          zIndex: 12, textAlign: 'center', padding: '14px 24px', borderRadius: 4,
          background: 'rgba(15,17,21,0.95)', border: '1px solid #ffd23f',
          color: '#fff', fontSize: 14, pointerEvents: 'none',
        }}>
          {!roadNetwork
            ? (multiplayerLobby.is_host ? 'Search a city to begin the race.' : 'Waiting for the host to pick a city…')
            : isLoadingMap ? 'Loading map…' : 'Waiting for all racers to load the map…'}
        </div>
      )}

      {isRace && weatherLocation && (
        <div style={{
          position: 'absolute', bottom: 8, left: '50%', transform: 'translateX(-50%)',
          zIndex: 10, color: '#fff', background: 'rgba(0,0,0,0.5)',
          padding: '4px 12px', borderRadius: 4, fontSize: 12,
        }}>
          📍 {weatherLocation.split(',').slice(0, 2).join(',')}
        </div>
      )}
      <RaceCanvas
        trackData={roadNetwork ? undefined : trackData}
        roadNetwork = {roadNetwork}
        multiplayerSlot={multiplayerSlot}
        collisionResponse={collisionResponse}
        otherCars={otherCars}
        onOtherCarCollision={reportCarCollision}
        carSpec={{ colorHex: raceCarColor,
          // tire choice now affects the driving behavior
          tireStats:
            TIRE_STATS[selectedTire] ??
            TIRE_STATS.soft,
         }}
        roamTasks={roamTasks}
        onTaskCollected={collectTask}
        onTelemetry={handleTelemetry}
        npcEnabled={isRace && !multiplayerLobby}
        multiplayerEnabled={isRace && Boolean(multiplayerLobby)}
        multiplayerReady={isMultiplayerMapReady}
        raceStartAt={raceStartAt}
        key={raceRun}
        onRaceUpdate={setRaceInfo}
        racePlaces={racePlaces} />

      {/* Current weather is shown as a decorative edge effect in both Race and Roam. */}
      <WeatherEffects weather={weather} locationName={weatherLocation} />

      {/* Prompt guests when their session ends. */}
      {isGuest && shouldShowGuestFinishPrompt && (
        <div className="guest-finish-overlay">
          <section
            className="guest-finish-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="guest-finish-title"
          >
            <p className="guest-finish-kicker">
              SESSION COMPLETE
            </p>

            <h2 id="guest-finish-title">
              Keep your SpeedBucks?
            </h2>

            <p>
              Your current guest balance is $
              {walletBalance ?? 0} SpeedBucks.
            </p>

            <p>
              Create an account to preserve your progress, or
              continue as a guest and reset your temporary rewards.
            </p>

            {guestFinishError && (
              <p className="guest-finish-error" role="alert">
                {guestFinishError}
              </p>
            )}

            <button
              type="button"
              className="guest-finish-primary"
              onClick={onCreateAccount}
            >
              CREATE ACCOUNT & SAVE
            </button>

            <button
              type="button"
              className="guest-finish-secondary"
              onClick={handleContinueAsGuest}
            >
              CONTINUE AS GUEST
            </button>

            <p className="guest-finish-note">
              Continuing as a guest resets your SpeedBucks and
              returns your car to its default setup.
            </p>
          </section>
        </div>
      )}
    </main>
  )
}

export default PlayerHome
