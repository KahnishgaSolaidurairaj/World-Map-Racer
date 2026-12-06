import {
  getWeatherDescription,
  getWeatherIcon,
} from '../../data/weatherService'

function getWeatherEffect(weather) {
  const code = Number(weather?.weather_code) // Note: to manually test change the number here based on the weather view you want to see

  if (code >= 95 && code <= 99) return 'storm'
  if (code >= 71 && code <= 86) return 'snow'
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain'
  if (code === 45 || code === 48) return 'fog'
  if (code === 2 || code === 3) return 'cloudy'
  return 'clear'
}

function WeatherEffects({ weather, locationName }) {
  if (!weather) return null

  const effect = getWeatherEffect(weather)
  const description = getWeatherDescription(weather.weather_code)
  const icon = getWeatherIcon(weather.weather_code, weather.is_day)

  return (
    <div
      className={`weather-effects weather-effects--${effect}`}
      aria-label={`Current weather in ${locationName || 'the selected area'}: ${description}`}
    >
      <div className="weather-effects__rail weather-effects__rail--left">
        <span className="weather-effects__status">
          <span aria-hidden="true">{icon}</span>
          <span>{description}</span>
        </span>
      </div>
      <div className="weather-effects__rail weather-effects__rail--right" aria-hidden="true" />
    </div>
  )
}

export default WeatherEffects
