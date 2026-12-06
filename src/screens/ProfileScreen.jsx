import { useEffect, useState } from 'react'
import TrackBackdrop from '../components/TrackBackdrop'
import HowToPlay from '../components/HowToPlay'
import ColorPicker from '../components/ColorPicker'
import { CAR_COLORS } from '../data/carColors'
import TireSelector, {TIRES,} from '../components/TireSelector'
import ModeSelect from '../components/ModeSelect'
import { supabase } from '../lib/supabaseClient'
import { loadAudioSettings, saveAudioSettings } from '../audio/gameAudio'
import './ProfileScreen.css'

function ProfileScreen({
  initialName,
  onContinue,
  onRewards,
  onFriends,
  hasUnclaimedRewards,
  hasIncomingFriendRequests,
  friendRequestsError,
  onLogout,
}) {
  const [userId, setUserId] = useState(null)
  const [name, setName] = useState(initialName || 'Racer')

  // Used to temporarily hold the name while the player edits it.
  const [nameInput, setNameInput] = useState(name)

  const [speedBucks, setSpeedBucks] = useState(0)

  // Red is the default car color.
  const [carColor, setCarColor] = useState('red')

  // Soft tires are available for free to new players.
  const [selectedTire, setSelectedTire] = useState('soft')

  // Keep track of which tires the player owns.
  // Soft tires are automatically owned.
  const [ownedTires, setOwnedTires] = useState(['soft'])

  // Controls whether the tire store is visible.
  const [showTireStore, setShowTireStore] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [showSettings, setShowSettings] = useState(false)
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)
  const [musicEnabled, setMusicEnabled] = useState(() => loadAudioSettings().musicEnabled)
  const [sfxEnabled, setSfxEnabled] = useState(() => loadAudioSettings().sfxEnabled)
  const [musicVolume, setMusicVolume] = useState(() => loadAudioSettings().musicVolume)

  // Controls the Race / Roam pathway picker shown before driving starts.
  const [showModeSelect, setShowModeSelect] = useState(false)

  useEffect(() => {
    let isMounted = true

    async function loadProfile() {
      const { data: authData, error: authError } = await supabase.auth.getUser()

      if (authError || !authData.user) {
        if (isMounted) setProfileError(authError?.message || 'Please sign in again.')
        return
      }

      const [profileResult, tiresResult] = await Promise.all([
        supabase
          .from('profiles')
          .select('racer_name, speed_bucks, car_color_id, selected_tire_id')
          .eq('user_id', authData.user.id)
          .single(),
        supabase
          .from('user_tires')
          .select('tire_id')
          .eq('user_id', authData.user.id),
      ])

      if (profileResult.error || tiresResult.error) {
        if (isMounted) {
          setProfileError(
            profileResult.error?.message || tiresResult.error?.message || 'Could not load your garage.'
          )
        }
        return
      }

      if (isMounted) {
        setUserId(authData.user.id)
        setName(profileResult.data.racer_name)
        setNameInput(profileResult.data.racer_name)
        setSpeedBucks(profileResult.data.speed_bucks)
        setCarColor(profileResult.data.car_color_id)
        setSelectedTire(profileResult.data.selected_tire_id)
        setOwnedTires(tiresResult.data.map((tire) => tire.tire_id))
      }
    }

    loadProfile()

    return () => {
      isMounted = false
    }
  }, [])

  // Save the edited racer name.
  async function saveName() {
    const trimmedName = nameInput.trim()

    // Don't allow the name to be completely empty.
    if (!trimmedName) {
      return
    }

    const { error } = await supabase
      .from('profiles')
      .update({ racer_name: trimmedName })
      .eq('user_id', userId)

    if (error) {
      setProfileError(error.message)
      return
    }

    setName(trimmedName)
  }

  // Change the player's car color and save it.
  async function selectCarColor(color) {
    const { error } = await supabase
      .from('profiles')
      .update({ car_color_id: color })
      .eq('user_id', userId)

    if (error) {
      setProfileError(error.message)
      return
    }

    setCarColor(color)
  }

  // Select a tire that the player already owns.
  async function selectTire(tireId) {
    if (!ownedTires.includes(tireId)) {
      return
    }

    const { error } = await supabase
      .from('profiles')
      .update({ selected_tire_id: tireId })
      .eq('user_id', userId)

    if (error) {
      setProfileError(error.message)
      return
    }

    setSelectedTire(tireId)
  }

  // Buy a tire using SpeedBucks.
  async function buyTire(tire) {
    // Don't let the player purchase the same tire twice.
    if (ownedTires.includes(tire.id)) {
      return
    }

    // Make sure the player has enough SpeedBucks.
    if (speedBucks < tire.price) {
      return
    }

    const { data, error } = await supabase.rpc('purchase_tire', {
      requested_tire_id: tire.id,
    })

    if (error) {
      setProfileError(error.message)
      return
    }

    setSpeedBucks(data.speed_bucks)
    setOwnedTires((currentTires) => [...currentTires, tire.id])
    setSelectedTire(data.selected_tire_id)
  }

  async function logout() {
    await onLogout()
  }

  return (
    <main className="profile-screen">
      {/* Reuse the same racing-track background as the login screen. */}
      <TrackBackdrop />

      <section className="profile-card">
        {/* Racing-style checkered strip across the top. */}
        <div className="flag-strip" aria-hidden="true" />

        <div className="profile-body">

          {profileError && (
            <p className="field-error" role="alert">
              {profileError}
            </p>
          )}
          {friendRequestsError && (
            <p className="field-error" role="alert">
              Could not check friend requests: {friendRequestsError}
            </p>
          )}

          {/* Top of profile */}
          <div className="profile-top">
            <button
              type="button"
              className="profile-rewards-button"
              onClick={onRewards}
              aria-label={hasUnclaimedRewards ? 'Rewards, unclaimed rewards available' : 'Rewards'}
            >
              Rewards
              {hasUnclaimedRewards && (
                <span className="unclaimed-rewards-dot" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              className="profile-rewards-button"
              onClick={onFriends}
              aria-label={hasIncomingFriendRequests
                ? 'Friends, incoming friend requests'
                : 'Friends'}
            >
              Friends
              {hasIncomingFriendRequests && (
                <span className="unclaimed-rewards-dot" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              className="profile-settings-button"
              onClick={() => setShowSettings((isOpen) => !isOpen)}
              aria-label="Open settings"
              aria-expanded={showSettings}
            >
              <span aria-hidden="true">⚙</span>
            </button>
          </div>

          {showSettings && (
            <aside className="profile-settings-menu" aria-label="Profile settings">
              <div className="profile-settings-heading">
                <h2>Settings</h2>
                <button
                  type="button"
                  className="profile-settings-close"
                  onClick={() => setShowSettings(false)}
                  aria-label="Close settings"
                >
                  ×
                </button>
              </div>

              <label className="profile-volume-setting" htmlFor="profile-music-volume">
                <span>
                  <strong>Game music</strong>
                  <small>Music will be available in a future update.</small>
                </span>
                <output htmlFor="profile-music-volume">{musicVolume}%</output>
              </label>
              <input
                id="profile-music-volume"
                className="profile-volume-slider"
                type="range"
                min="0"
                max="100"
                value={musicVolume}
                onChange={(event) => setMusicVolume(event.target.value)}
                aria-label="Game music volume"
              />

              <HowToPlay onOpen={() => setShowSettings(false)} />

              <button
                type="button"
                className="profile-logout-button"
                onClick={() => setShowLogoutConfirm(true)}
              >
                Logout
              </button>
            </aside>
          )}

          {showLogoutConfirm && (
            <div className="logout-modal-backdrop" role="presentation">
              <section
                className="logout-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="logout-modal-title"
              >
                <p className="logout-modal-kicker">SESSION SETTINGS</p>
                <h2 id="logout-modal-title">Exit game?</h2>
                <p>Your current account progress is saved. You can sign back in anytime.</p>
                <div className="logout-modal-actions">
                  <button
                    type="button"
                    className="logout-cancel-button"
                    onClick={() => setShowLogoutConfirm(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="logout-confirm-button"
                    onClick={logout}
                  >
                    Exit game
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* Page heading */}
          <div className="profile-heading">
            <p className="eyebrow">RACER GARAGE</p>

            <h1>Profile</h1>

            <p>
              Tune your racer before you hit the road.
            </p>
          </div>

          {/* Racer name section */}
          <section className="profile-section">
            <h2>Racer Name</h2>

            <div className="name-editor">
              <input
                type="text"
                value={nameInput}
                onChange={(event) => setNameInput(event.target.value)}
                maxLength={24}
                aria-label="Racer name"
              />

              <button
                type="button"
                className="small-action-button"
                onClick={saveName}
              >
                SAVE
              </button>
            </div>
          </section>

          {/* SpeedBucks section */}
          <section className="profile-section">
            <h2>SpeedBucks</h2>

            <div className="bucks-panel">
              <span className="large-bucks-symbol" aria-hidden="true">
                $
              </span>

              <div>
                <strong>{speedBucks}</strong>
                <span>SpeedBucks</span>
              </div>
            </div>
          </section>

          {/* Car color section */}
          <section className="profile-section">
            <h2>Car Specs:</h2>
            <div className="car-customization">

            {/*preview of the car body color and wheel style based on user selection */}
            <div className="car-preview-panel">
              <p className="preview-label">CURRENT CAR</p>
            
              <div
                  className={`car-preview car-${carColor}`}
                  data-tire={selectedTire}
                >
                  {/* Top of the little CSS-made car. */}
                  <div className="car-roof">
                    <div className="car-window" />
                  </div>

                  {/* Main car body. */}
                  <div className="car-body">

                    {/* Front wheel */}
                    <div
                      className={`preview-wheel wheel-front wheel-${selectedTire}`}
                    >
                      <span className="preview-wheel-center" />
                    </div>

                    {/* Rear wheel */}
                    <div
                      className={`preview-wheel wheel-rear wheel-${selectedTire}`}
                    >
                      <span className="preview-wheel-center" />
                    </div>
                  </div>

                  {/* Front bumper. */}
                  <div className="car-front" />

                </div>

                {/* Show the currently selected choices under the car. */}
                <p className="preview-status">
                  {CAR_COLORS.find((color) => color.id === carColor)?.label}{' '}
                  /{' '}
                  {TIRES.find((tire) => tire.id === selectedTire)?.label}
                </p>
              </div>

              {/*SELECTED CAR COLOR*/}
              {/* ColorPicker displays the four available car colors. The selected color is  stored in ProfileScreen. */}
              <ColorPicker
                selectedColor={carColor}
                onSelect={selectCarColor}
              />
          </div>    
        </section>

          {/* Tire section */}
          {/* TireSelector handles tire selection and the tire store. */}
          <TireSelector
            selectedTire={selectedTire}
            ownedTires={ownedTires}
            speedBucks={speedBucks}
            showTireStore={showTireStore}
            onSelectTire={selectTire}
            onBuyTire={buyTire}
            onToggleStore={() => setShowTireStore(!showTireStore)}
          />

          {/* Ask for a pathway before continuing to the player home screen. */}
          <button
            type="button"
            className="drive-button"
            onClick={() => setShowModeSelect(true)}
          >
            SAVE & START DRIVING
          </button>

          {showModeSelect && (
            <ModeSelect
              onSelect={(mode) => {
                setShowModeSelect(false)
                onContinue(mode)
              }}
              onCancel={() => setShowModeSelect(false)}
            />
          )}

        </div>
      </section>
    </main>
  )
}

export default ProfileScreen