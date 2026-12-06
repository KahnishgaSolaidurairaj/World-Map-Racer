import TrackBackdrop from '../components/TrackBackdrop'
import './WelcomeScreen.css'

const FEATURES = [
  {
    glyph: '🌦',
    title: 'Live weather, live grip',
    detail:
      'Real-time conditions wherever you race — rain, wind and heat all change how the car behaves.',
  },
  {
    glyph: '💰',
    title: 'Earn Speedbucks',
    detail:
      'Build a daily streak and finish on the podium to bank Speedbucks for car mods and power-ups.',
  },
  {
    glyph: '🗺',
    title: 'Race or explore',
    detail:
      'Pick any spot on the map, then run 3, 5 or 10 laps — or go explore and clear tasks for bonus payouts.',
  },
]

function WelcomeScreen({ onPlay }) {
  return (
    <main className="welcome">
      <TrackBackdrop />

      <section>
        <div className="welcome-copy">
          <h1 className="welcome-title">
            World Map
            <span className="line-2">Racer</span>
          </h1>
          <div className="title-rule" aria-hidden="true" />

          <p className="welcome-tagline">
            Drive the real world. Pick a place, check the live weather, tune your
            car for the conditions and race the route or explore it and complete
            tasks for Speedbucks.
          </p>

          <button type="button" className="btn btn-primary welcome-play" onClick={onPlay}>
            Play
          </button>
        </div>

        <ul className="feature-list">
          {FEATURES.map((feature) => (
            <li key={feature.title}>
              <span className="glyph" aria-hidden="true">
                {feature.glyph}
              </span>
              <span>
                <strong>{feature.title}</strong>
                <span className="detail">{feature.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}

export default WelcomeScreen
