// Vehicle dimensions in world-space meters.
const CAR_LENGTH = 3.6
const CAR_WIDTH = 1.8

// Controls how much collision energy is retained after impact.
const RESTITUTION = 0.35

// Small separation margin prevents vehicles from remaining overlapped.
const COLLISION_SLOP = 0.03

// Converts the car's heading and speed into an X/Y velocity vector.
function getVelocityVector(car) {
    return {
        x: Math.sin(car.heading) * car.velocity,
        y: -Math.cos(car.heading) * car.velocity,
    }
}

// Converts an X/Y velocity vector back into the car's movement.
function setVelocityVector(car, vx, vy) {
    const speed = Math.hypot(vx, vy)

    if (speed < 0.05) {
        car.velocity = 0
        return
    }

    car.heading = Math.atan2(vx, -vy)
    car.velocity = speed
}

// Applies an external collision impulse to one vehicle.
// Used when another multiplayer player reports a collision.
export function applyCollisionImpulse(car, impulseX, impulseY) {
    if (!car || !Number.isFinite(impulseX) || !Number.isFinite(impulseY)) {
        return
    }

    const velocity = getVelocityVector(car)

    setVelocityVector(
        car,
        velocity.x + impulseX,
        velocity.y + impulseY
    )
}

// Returns the forward and sideways axes of a rotated vehicle.
function getCarAxes(car) {
    return [
        {
            x: Math.sin(car.heading),
            y: -Math.cos(car.heading),
        },
        {
            x: Math.cos(car.heading),
            y: Math.sin(car.heading),
        },
    ]
}

// Calculates how far a vehicle extends along a given axis.
function getProjectionRadius(car, axis, axes) {
    const halfLength = CAR_LENGTH / 2
    const halfWidth = CAR_WIDTH / 2

    return (
        halfLength * Math.abs(axes[0].x * axis.x + axes[0].y * axis.y) +
        halfWidth * Math.abs(axes[1].x * axis.x + axes[1].y * axis.y)
    )
}

// Finds the minimum-overlap collision axis using SAT.
// This identifies whether the impact is primarily against
// the front, rear, or side of either vehicle.
function getCollisionNormal(carA, carB) {
    const dx = carB.x - carA.x
    const dy = carB.y - carA.y

    const axesA = getCarAxes(carA)
    const axesB = getCarAxes(carB)

    const testAxes = [...axesA, ...axesB]

    let minimumOverlap = Infinity
    let collisionNormal = null

    for (const axis of testAxes) {
        const distance = Math.abs(dx * axis.x + dy * axis.y)

        const radiusA = getProjectionRadius(carA, axis, axesA)
        const radiusB = getProjectionRadius(carB, axis, axesB)

        const overlap = radiusA + radiusB - distance

        if (overlap <= 0) {
            return null
        }

        if (overlap < minimumOverlap) {
            minimumOverlap = overlap

            const direction = dx * axis.x + dy * axis.y

            collisionNormal = direction >= 0
                ? { x: axis.x, y: axis.y }
                : { x: -axis.x, y: -axis.y }
        }
    }

    if (!collisionNormal) return null

    return {
        normal: collisionNormal,
        penetration: minimumOverlap,
    }
}

// Resolves a collision between two vehicles.
// Set applyToB=false when B is a remote multiplayer vehicle,
// because its movement is controlled by its own client.
export function resolveCarCollision(
    carA,
    carB,
    collisionDistance = 2.4,
    { applyToB = true } = {}
) {
    if (!carA || !carB) return null

    const collision = getCollisionNormal(carA, carB)

    if (!collision) return null

    const { normal, penetration } = collision

    const nx = normal.x
    const ny = normal.y

    // Get both vehicles' current movement vectors.
    const velocityA = getVelocityVector(carA)
    const velocityB = getVelocityVector(carB)

    // Relative velocity along the collision normal.
    const relativeVelocity =
        (velocityB.x - velocityA.x) * nx +
        (velocityB.y - velocityA.y) * ny

    // Only closing vehicles generate a velocity-dependent impact.
    const closingSpeed = Math.max(0, -relativeVelocity)

    // A small minimum impulse also separates cars touching
    // side-by-side while traveling at approximately the same speed.
    const minimumImpulse = Math.min(
        2.5,
        Math.max(
            0.6,
            (Math.abs(carA.velocity) + Math.abs(carB.velocity)) * 0.08
        )
    )

    // Equal-mass collision response with restitution.
    const impactImpulse = closingSpeed * (1 + RESTITUTION) / 2

    const impulseMagnitude = Math.max(
        impactImpulse,
        minimumImpulse
    )

    // Vehicle A receives an impulse away from vehicle B.
    const impulseAX = -nx * impulseMagnitude
    const impulseAY = -ny * impulseMagnitude

    // Vehicle B receives the opposite impulse.
    const impulseBX = nx * impulseMagnitude
    const impulseBY = ny * impulseMagnitude

    // Apply the collision impulses.
    setVelocityVector(
        carA,
        velocityA.x + impulseAX,
        velocityA.y + impulseAY
    )

    if (applyToB) {
        setVelocityVector(
            carB,
            velocityB.x + impulseBX,
            velocityB.y + impulseBY
        )
    }

    // Correct vehicle positions so they no longer overlap.
    const correction = penetration + COLLISION_SLOP

    if (applyToB) {
        carA.x -= nx * correction / 2
        carA.y -= ny * correction / 2

        carB.x += nx * correction / 2
        carB.y += ny * correction / 2
    } else {
        // The remote vehicle is controlled by another client.
        // Move the local vehicle completely out of the overlap.
        carA.x -= nx * correction
        carA.y -= ny * correction
    }

    // Return the impulse for the other multiplayer vehicle.
    return {
        hit: true,
        normalX: nx,
        normalY: ny,
        penetration,
        impulseX: impulseBX,
        impulseY: impulseBY,
        impulseMagnitude,
    }
}