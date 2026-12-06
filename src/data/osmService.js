import { supabase } from '../lib/supabaseClient'

const GEOCODING_TIMEOUT_MS = 8000
const MAP_CACHE_DB_NAME = 'world-map-racer-map-cache'
const MAP_CACHE_DB_VERSION = 1
const CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
const MAX_CACHED_REGIONS = 12
const PRELOAD_RADIUS_METERS = 1200
let mapCacheDbPromise

function openMapCache() {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
        return Promise.reject(new Error('IndexedDB is unavailable'))
    }

    if (!mapCacheDbPromise) {
        mapCacheDbPromise = new Promise((resolve, reject) => {
            const request = window.indexedDB.open(MAP_CACHE_DB_NAME, MAP_CACHE_DB_VERSION)
            request.onupgradeneeded = () => {
                const db = request.result
                if (!db.objectStoreNames.contains('places')) {
                    db.createObjectStore('places', { keyPath: 'query' })
                }
                if (!db.objectStoreNames.contains('roads')) {
                    db.createObjectStore('roads', { keyPath: 'key' })
                }
            }
            request.onsuccess = () => resolve(request.result)
            request.onerror = () => {
                mapCacheDbPromise = null
                reject(request.error)
            }
        })
    }

    return mapCacheDbPromise
}

async function readCache(storeName, key) {
    const db = await openMapCache()
    return new Promise((resolve, reject) => {
        const request = db.transaction(storeName, 'readonly').objectStore(storeName).get(key)
        request.onsuccess = () => resolve(request.result ?? null)
        request.onerror = () => reject(request.error)
    })
}

async function readAllCache(storeName) {
    const db = await openMapCache()
    return new Promise((resolve, reject) => {
        const request = db.transaction(storeName, 'readonly').objectStore(storeName).getAll()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
    })
}

async function writeCache(storeName, value) {
    const db = await openMapCache()
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readwrite')
        transaction.objectStore(storeName).put(value)
        transaction.oncomplete = () => resolve()
        transaction.onerror = () => reject(transaction.error)
        transaction.onabort = () => reject(transaction.error)
    })
}

async function deleteCacheEntry(storeName, key) {
    const db = await openMapCache()
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readwrite')
        transaction.objectStore(storeName).delete(key)
        transaction.oncomplete = () => resolve()
        transaction.onerror = () => reject(transaction.error)
        transaction.onabort = () => reject(transaction.error)
    })
}

function warnCacheFailure(error) {
    console.warn('Map cache is unavailable; continuing with live map data.', error)
}

export async function geocodePlace(query) {
    const normalizedQuery = query.trim().toLocaleLowerCase()
    try {
        const cached = await readCache('places', normalizedQuery)
        if (cached && Date.now() - cached.cachedAt < CACHE_MAX_AGE_MS) {
            return cached.place
        }
    } catch (error) {
        warnCacheFailure(error)
    }

    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&countrycodes=us&limit=1`
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), GEOCODING_TIMEOUT_MS)

    try {
        const response = await fetch(url, {
            headers: {'Accept-Language' : 'en'},
            signal: controller.signal,
        })

        if (!response.ok) {
            throw new Error(`Location search failed (${response.status}).`)
        }

        const results = await response.json()
        if (!Array.isArray(results) || results.length === 0) {
            throw new Error('Location not found')
        }

        const lat = Math.round(Number.parseFloat(results[0].lat) * 1000) / 1000
        const lon = Math.round(Number.parseFloat(results[0].lon) * 1000) / 1000
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
            throw new Error('Location search returned invalid coordinates.')
        }

        const place = { lat, lon, name: results[0].display_name }
        try {
            await writeCache('places', {
                query: normalizedQuery,
                place,
                cachedAt: Date.now(),
            })
        } catch (error) {
            warnCacheFailure(error)
        }
        return place
    } catch (error) {
        if (error.name === 'AbortError') {
            throw new Error('Location search timed out. Please try again.', { cause: error })
        }
        throw error
    } finally {
        clearTimeout(timeoutId)
    }
}

const OVERPASS_ENDPOINTS = [
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
]

const ROUTING_API = 'https://router.project-osrm.org/route/v1/driving'
const ROUTING_TIMEOUT_MS = 12000

// Bound total wait time across public Overpass servers.
const TOTAL_CLIENT_TIMEOUT_MS = 60000
const ENDPOINT_TIMEOUT_MS = 60000

function distanceMeters(lat1, lon1, lat2, lon2) {
    const radians = (degrees) => (degrees * Math.PI) / 180
    const latDelta = radians(lat2 - lat1)
    const lonDelta = radians(lon2 - lon1)
    const a = Math.sin(latDelta / 2) ** 2 +
        Math.cos(radians(lat1)) * Math.cos(radians(lat2)) *
        Math.sin(lonDelta / 2) ** 2
    return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function roadsWithinRadius(elements, lat, lon, radiusMeters) {
    return elements.filter((way) =>
        way.type === 'way' &&
        Array.isArray(way.geometry) &&
        way.geometry.some((node) =>
            distanceMeters(lat, lon, node.lat, node.lon) <= radiusMeters
        )
    )
}

async function findCachedRoads(lat, lon, radiusMeters, includeExpired = false) {
    const cachedRegions = await readAllCache('roads')
    const now = Date.now()
    const matchingRegion = cachedRegions
        .filter((region) =>
            !region.elements?.some((element) =>
                typeof element.id === 'string' && element.id.startsWith('routed-')
            ) &&
            (includeExpired || now - region.cachedAt < CACHE_MAX_AGE_MS) &&
            distanceMeters(lat, lon, region.lat, region.lon) + radiusMeters <= region.radiusMeters
        )
        .sort((a, b) => b.cachedAt - a.cachedAt)[0]

    if (!matchingRegion) return null

    matchingRegion.lastAccessedAt = now
    await writeCache('roads', matchingRegion)
    return roadsWithinRadius(matchingRegion.elements, lat, lon, radiusMeters)
}

async function saveRoadRegion(lat, lon, elements, radiusMeters) {
    const cachedRegions = await readAllCache('roads')
    const key = `${lat.toFixed(5)},${lon.toFixed(5)},${radiusMeters}`
    await writeCache('roads', {
        key,
        lat,
        lon,
        elements,
        radiusMeters,
        cachedAt: Date.now(),
        lastAccessedAt: Date.now(),
    })

    const alreadyCached = cachedRegions.some((region) => region.key === key)
    const now = Date.now()
    const regionsToRemove = cachedRegions
        .filter((region) => region.key !== key)
        .sort((a, b) => {
            const aExpired = now - a.cachedAt >= CACHE_MAX_AGE_MS
            const bExpired = now - b.cachedAt >= CACHE_MAX_AGE_MS
            if (aExpired !== bExpired) return aExpired ? -1 : 1
            return (a.lastAccessedAt ?? a.cachedAt) - (b.lastAccessedAt ?? b.cachedAt)
        })
        .slice(0, Math.max(0, cachedRegions.length + (alreadyCached ? 0 : 1) - MAX_CACHED_REGIONS))
    await Promise.all(regionsToRemove.map((region) => deleteCacheEntry('roads', region.key)))
}

async function fetchRoutedRoads(lat, lon, radiusMeters) {
    const latOffset = (radiusMeters * 0.55) / METERS_PER_DEG_LAT
    const lonOffset = latOffset / Math.cos((lat * Math.PI) / 180)
    const rowOffsets = [-latOffset, 0, latOffset]
    const columnOffsets = [-lonOffset, 0, lonOffset]
    const coordinates = rowOffsets.flatMap((rowOffset, rowIndex) => {
        const columns = rowIndex % 2 === 0 ? columnOffsets : [...columnOffsets].reverse()
        return columns.map((columnOffset) =>
            `${lon + columnOffset},${lat + rowOffset}`
        )
    }).join(';')
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), ROUTING_TIMEOUT_MS)

    try {
        const response = await fetch(
            `${ROUTING_API}/${coordinates}?overview=full&geometries=geojson&steps=false`,
            { signal: controller.signal }
        )
        if (!response.ok) {
            throw new Error(`Road routing request failed (${response.status}).`)
        }

        const data = await response.json()
        const routeCoordinates = data.routes?.[0]?.geometry?.coordinates
        if (data.code !== 'Ok' || !Array.isArray(routeCoordinates) || routeCoordinates.length < 2) {
            throw new Error('Road routing returned no drivable roads near this location.')
        }

        return [{
            type: 'way',
            id: `routed-${lat.toFixed(5)}-${lon.toFixed(5)}`,
            tags: { highway: 'residential' },
            geometry: routeCoordinates.map(([routeLon, routeLat]) => ({
                lat: routeLat,
                lon: routeLon,
            })),
        }]
    } finally {
        clearTimeout(timeoutId)
    }
}

export async function fetchRoadNetwork(lat, lon, radiusMeters = 800, { allowRoutedFallback = true } = {}) {
    let staleCachedRoads = null
    try {
        const cachedRoads = await findCachedRoads(lat, lon, radiusMeters)
        if (cachedRoads) return cachedRoads

        staleCachedRoads = await findCachedRoads(lat, lon, radiusMeters, true)
    } catch (error) {
        warnCacheFailure(error)
    }

    const preloadRadiusMeters = Math.max(radiusMeters, PRELOAD_RADIUS_METERS)
    const deadlineController = new AbortController()
    const deadlineTimeoutId = setTimeout(
        () => deadlineController.abort(),
        TOTAL_CLIENT_TIMEOUT_MS
    )
    let nextEndpointIndex = 0
    let lastError

    async function requestFromAvailableEndpoints() {
        while (!deadlineController.signal.aborted && nextEndpointIndex < OVERPASS_ENDPOINTS.length) {
            const endpoint = OVERPASS_ENDPOINTS[nextEndpointIndex]
            nextEndpointIndex += 1
            const controller = new AbortController()
            const abortForDeadline = () => controller.abort()
            deadlineController.signal.addEventListener('abort', abortForDeadline, { once: true })
            const timeoutId = setTimeout(() => controller.abort(), ENDPOINT_TIMEOUT_MS)

            try {
                const { data, error } = await supabase.functions.invoke('osm-overpass', {
                    body: { endpoint, lat, lon, radiusMeters: preloadRadiusMeters },
                    signal: controller.signal,
                })

                if (error) {
                    const status = error.context instanceof Response
                        ? ` (${error.context.status})`
                        : ''
                    lastError = new Error(`Overpass request through Supabase failed${status}.`, {
                        cause: error,
                    })
                    continue
                }

                if (data?.remark && /timed out|timeout|out of memory/i.test(data.remark)) {
                    lastError = new Error('Overpass was too busy to complete the map request.')
                    continue
                }
                if (!Array.isArray(data?.elements)) {
                    lastError = new Error('Overpass returned an invalid map response.')
                    continue
                }
                if (data.elements.length === 0) {
                    lastError = new Error('Overpass returned no roads near this location.')
                    continue
                }

                deadlineController.abort()
                return data.elements
            } catch (error) {
                if (!deadlineController.signal.aborted) {
                    lastError = controller.signal.aborted || error.name === 'AbortError'
                        ? new Error('Overpass request timed out.')
                        : error
                }
            } finally {
                clearTimeout(timeoutId)
                deadlineController.signal.removeEventListener('abort', abortForDeadline)
            }
        }

        return null
    }

    try {
        const [firstResult, secondResult] = await Promise.all([
            requestFromAvailableEndpoints(),
            requestFromAvailableEndpoints(),
        ])
        const elements = firstResult ?? secondResult
        if (elements) {
            try {
                await saveRoadRegion(lat, lon, elements, preloadRadiusMeters)
            } catch (error) {
                warnCacheFailure(error)
            }
            return roadsWithinRadius(elements, lat, lon, radiusMeters)
        }
    } finally {
        clearTimeout(deadlineTimeoutId)
    }

    if (staleCachedRoads?.length) {
        console.warn('Live map providers are unavailable; using cached map data.')
        return staleCachedRoads
    }

    if(allowRoutedFallback) {
        try {
            console.warn('OpenStreetMap road providers are unavailable; using simplified routed roads.')
            const routedRoads = await fetchRoutedRoads(lat, lon, preloadRadiusMeters)
            return roadsWithinRadius(routedRoads, lat, lon, radiusMeters)
        } catch (error) {
            lastError = error
        }
    }

    if (deadlineController.signal.aborted) {
        throw new Error('Map data providers are temporarily unavailable. Please try again shortly.', {
            cause: lastError,
        })
    }
    throw lastError ?? new Error('All map data providers failed.')

}

const METERS_PER_DEG_LAT = 111320
function projectToLocalMeters(lat, lon, originLat, originLon) {
    const metersPerDegLon = METERS_PER_DEG_LAT * Math.cos((originLat * Math.PI) / 180)

    const x = (lon - originLon) * metersPerDegLon
    const y = -(lat - originLat) * METERS_PER_DEG_LAT

    return { x, y }
}

export function buildRoadNetwork(elements, originLat, originLon) {
    return elements
        .filter((el) => el.type === 'way' && el.geometry)
        .map((way) => ({
            id: way.id,
            highwayType: way.tags?.highway,
            name: way.tags?.name,
            points: way.geometry.map((node) =>
                projectToLocalMeters(node.lat, node.lon, originLat, originLon)
            ),
        }))
}