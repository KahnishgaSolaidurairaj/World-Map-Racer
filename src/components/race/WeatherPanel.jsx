import { useState } from 'react'

import TireSelector from '../TireSelector'

import {
  getTireRecommendation,
  getWeatherDescription,
  getWeatherIcon,
} from '../../data/weatherService'


/* WeatherPanel displays the current weather at the player's selected race destination.
  It also lets the player to open the car-spec controls without leaving the race screen.*/
function WeatherPanel({
  weather,
  locationName,
  selectedTire,
  ownedTires,
  speedBucks,
  onSelectTire,
  onBuyTire,
  purchasingTireId,
}) {

  // Controls whether the tire/car-spec controls are open.
  const [showSpecs, setShowSpecs] = useState(false)
  const [showTireStore, setShowTireStore] = useState(false)

  // No weather means there is nothing to display yet.
  if (!weather) {
    return null
  }

  // Determine the game's recommended tire.
  const recommendation = getTireRecommendation(weather)

  // Check whether the recommended tire is already owned.
  const recommendationOwned =
    ownedTires.includes(recommendation.tire)

  return (
    <aside
      className="weather-panel"
      aria-label="Current weather"
    >

      {!showSpecs ? (

        <>
          {/* WEATHER HEADER*/}
          <div className="weather-panel-header">

            <div>
              <p className="weather-eyebrow">
                CURRENT WEATHER
              </p>

              <h2>{locationName}</h2>
            </div>

            <span
              className="weather-icon"
              aria-hidden="true"
            >
              {getWeatherIcon(weather.weather_code, weather.is_day)}
            </span>

          </div>


          {/* TEMPERATURE */}
          <div className="weather-temperature">

            <strong>
              {Math.round(weather.temperature_2m)}°F
            </strong>

            <span>
              {getWeatherDescription(
                weather.weather_code
              )}
            </span>

          </div>


          {/* WEATHER DETAILS */}
          <div className="weather-details">

            <div>
              <span>Feels Like</span>

              <strong>
                {Math.round(
                  weather.apparent_temperature
                )}°F
              </strong>
            </div>

            <div>
              <span>Wind</span>

              <strong>
                {Math.round(
                  weather.wind_speed_10m
                )} mph
              </strong>
            </div>

            <div>
              <span>Rain</span>

              <strong>
                {Number(
                  weather.rain ?? 0
                ).toFixed(1)} mm
              </strong>
            </div>

          </div>


          {/* GAME RECOMMENDATION */}
          <div className="weather-recommendation">

            <p className="recommendation-label">
              DRIVING CONDITIONS
            </p>

            <strong>
              {recommendation.title}
            </strong>

            <p>
              {recommendation.message}
            </p>

            <p className="recommended-tire">
              Recommended: {recommendation.tire} tire
            </p>

            {/* Explain the actual gameplay benefit of the recommended tire. */}
            <p className="recommended-tire-benefit">
              <strong>GAMEPLAY BENEFIT</strong>
              {recommendation.benefit}
            </p>

            {!recommendationOwned && (
              <p className="recommended-tire-warning">
                You do not currently own this tire.
              </p>
            )}

          </div>


          {/* CHANGE SPECS */}
          <button
            type="button"
            className="weather-spec-button"
            onClick={() => setShowSpecs(true)}
          >
            CHANGE CAR SPECS
          </button>

        </>

      ) : (

        <>
          {/* CAR SPECIFICATION VIEW */}
          <div className="weather-panel-header">

            <div>
              <p className="weather-eyebrow">
                CAR SPECS
              </p>

              <h2>Race Setup</h2>
            </div>

          </div>


          {/* The same TireSelector used in Profile screen.
              Here it is displayed in a smaller version. */}
          <TireSelector
            variant="compact"
            selectedTire={selectedTire}
            ownedTires={ownedTires}
            speedBucks={speedBucks}
            showTireStore={showTireStore}
            onSelectTire={onSelectTire}
            onBuyTire={onBuyTire}
            onToggleStore={() =>
                setShowTireStore((isOpen) => !isOpen)
            }
            purchasingTireId={purchasingTireId}
            />


          {/* Returning to the weather display. */}
          <button
            type="button"
            className="weather-spec-button weather-back-button"
            onClick={() => setShowSpecs(false)}
          >
            BACK TO WEATHER
          </button>

        </>

      )}

    </aside>
  )
}

export default WeatherPanel