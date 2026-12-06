import { useState } from 'react'
import './HowToPlay.css'

function HowToPlay() {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        className="settings-tutorial-button"
        onClick={() => setIsOpen(true)}
        aria-haspopup="dialog"
      >
        <span aria-hidden="true">?</span>
        How to play
      </button>

      {isOpen && (
        <div
          className="tutorial-backdrop"
          role="presentation"
          onClick={() => setIsOpen(false)}
        >
          <section
            className="tutorial-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tutorial-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="tutorial-header">
              <div>
                <p className="tutorial-kicker">DRIVER BRIEFING</p>
                <h2 id="tutorial-title">How to play</h2>
              </div>
              <button
                type="button"
                className="tutorial-close-button"
                onClick={() => setIsOpen(false)}
                aria-label="Close tutorial"
              >
                ×
              </button>
            </header>

            <p className="tutorial-intro">
              Pick Roam to explore and earn SpeedBucks. Race records your times
              on the leaderboard.
            </p>

            <div className="tutorial-columns">
              <section className="tutorial-section" aria-labelledby="tutorial-controls-title">
                <p className="tutorial-section-label">01 / DRIVE</p>
                <h3 id="tutorial-controls-title">Take the wheel</h3>
                <dl className="tutorial-controls">
                  <div>
                    <dt>Accelerate</dt>
                    <dd><kbd>W</kbd><span>/</span><kbd>↑</kbd></dd>
                  </div>
                  <div>
                    <dt>Brake / reverse</dt>
                    <dd><kbd>S</kbd><span>/</span><kbd>↓</kbd></dd>
                  </div>
                  <div>
                    <dt>Steer left</dt>
                    <dd><kbd>A</kbd><span>/</span><kbd>←</kbd></dd>
                  </div>
                  <div>
                    <dt>Steer right</dt>
                    <dd><kbd>D</kbd><span>/</span><kbd>→</kbd></dd>
                  </div>
                </dl>
              </section>

              <section className="tutorial-section" aria-labelledby="tutorial-earn-title">
                <p className="tutorial-section-label">02 / EARN</p>
                <h3 id="tutorial-earn-title">Collect on the road</h3>
                <p className="tutorial-section-copy">
                  In Roam, drive close to a map task to collect it automatically.
                </p>
                <dl className="tutorial-payouts">
                  <div><dt>Fuel Can</dt><dd>+3 SB</dd></div>
                  <div><dt>Checkpoint</dt><dd>+5 SB</dd></div>
                  <div><dt>Delivery</dt><dd>+10 SB</dd></div>
                </dl>
                <p className="tutorial-section-copy">
                  Your task tracker shows what remains. Claim daily login streak
                  and weekly login rewards from Rewards in the garage.
                </p>
              </section>
            </div>
          </section>
        </div>
      )}
    </>
  )
}

export default HowToPlay