import { TIRE_BENEFITS } from './tireStats'
// WEATHER SERVICE:
// This file handles communication with Open-Meteo.
//
// PlayerHome already gives us latitude and longitude after the player searches for a location. 
// We use those same coordinates to retrieve the current weather.


// Fetch current weather for a latitude/longitude.
export async function fetchCurrentWeather(latitude, longitude) {

  const url =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${encodeURIComponent(latitude)}` +
    `&longitude=${encodeURIComponent(longitude)}` +
    `&current=temperature_2m,apparent_temperature,precipitation,rain,showers,snowfall,weather_code,wind_speed_10m,is_day` +
    `&temperature_unit=fahrenheit` +
    `&wind_speed_unit=mph` +
    `&timezone=auto`

  const response = await fetch(url)

  // Stop if the weather API returned an error.
  if (!response.ok) {
    throw new Error('Unable to load current weather.')
  }

  const data = await response.json()

  // Make sure current weather exists.
  if (!data.current) {
    throw new Error('Current weather data was not available.')
  }

  return data.current
}


// WEATHER DESCRIPTIONS:
// Open-Meteo returns WMO weather codes rather than text.
// These convert the numeric codes into readable labels.
export function getWeatherDescription(code) {

  const descriptions = {
    0: 'Clear sky',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',

    45: 'Fog',
    48: 'Rime fog',

    51: 'Light drizzle',
    53: 'Moderate drizzle',
    55: 'Dense drizzle',

    56: 'Light freezing drizzle',
    57: 'Dense freezing drizzle',

    61: 'Slight rain',
    63: 'Moderate rain',
    65: 'Heavy rain',

    66: 'Light freezing rain',
    67: 'Heavy freezing rain',

    71: 'Slight snow',
    73: 'Moderate snow',
    75: 'Heavy snow',
    77: 'Snow grains',

    80: 'Slight rain showers',
    81: 'Moderate rain showers',
    82: 'Heavy rain showers',

    85: 'Slight snow showers',
    86: 'Heavy snow showers',

    95: 'Thunderstorm',
    96: 'Thunderstorm',
    97: 'Heavy thunderstorm',
    99: 'Thunderstorm',
  }

  return descriptions[code] ?? 'Unknown conditions'
}


// WEATHER ICON
// Open-Meteo provides an "is_day" value with the current weather:
//   1 = daytime
//   0 = nighttime
// We use that value so clear/partly cloudy conditions can display either a sun or a moon.
export function getWeatherIcon(code, isDay = 1) {

  // Clear or mainly clear:
  // During the day, use a sun. At night, use a moon.
  if (code === 0 || code === 1) {
    return isDay === 1 ? '☀' : '☾'
  }


  // Partly cloudy:
  // During the day, use a cloud. At night, use a moon as the primary icon.
  if (code === 2) {
    return isDay === 1 ? '☁' : '☾'
  }


  // Overcast:
  // The cloud makes sense at either time of day.
  if (code === 3) {
    return '☁'
  }


  // Fog.
  if (code === 45 || code === 48) {
    return '≋'
  }


  // Rain and drizzle.
  if (
    (code >= 51 && code <= 67) ||
    (code >= 80 && code <= 82)
  ) {
    return '☂'
  }


  // Snow.
  if (code >= 71 && code <= 86) {
    return '❄'
  }


  // Thunderstorms.
  if (code >= 95) {
    return 'ϟ'
  }


  // Fallback icon.
  return isDay === 1 ? '☀' : '☾'
}


// GAME WEATHER RECOMMENDATION//
// These are World Map Racer game rules. (NOT intended to be a real-world racing tire recommendation system)
// Current game rules:
//   Rain/snow/storm -> Wet
//   90°F+           -> Hard
//   Otherwise       -> Soft

export function getTireRecommendation(weather) {

  const code = weather.weather_code
  const temperature = weather.temperature_2m

  // Rain, snow, showers, or thunderstorms.
  const wetConditions =
    (code >= 51 && code <= 67) ||
    (code >= 71 && code <= 86) ||
    code >= 95

  if (wetConditions) {
    return {
      tire: 'wet',
      title: 'WET CONDITIONS',
      message:
        "Rain, snow, or storm conditions trigger the game’s wet-tire recommendation.",
      benefit: TIRE_BENEFITS.wet,
    }
  }

  // Very hot conditions.
  if (temperature >= 90) {
    return {
      tire: 'hard',
      title: 'HOT CONDITIONS',
      message:
        'At 90°F or higher, the game recommends the hard tire.',
      benefit: TIRE_BENEFITS.hard,
    }
  }

  // Normal dry conditions.
  return {
    tire: 'soft',
    title: 'DRY CONDITIONS',
    message:
      'For other conditions, the game recommends the soft tire as its default setup.',
    benefit: TIRE_BENEFITS.soft,
    }
}