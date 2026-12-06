import {useEffect, useState } from 'react'
import WelcomeScreen from './screens/WelcomeScreen'
import LoginScreen from './screens/LoginScreen'
import PlayerHome from './screens/PlayerHome'
import GuestHome from './screens/GuestHome'
import ProfileScreen from './screens/ProfileScreen';
import RewardsScreen from './screens/RewardsScreen'
import FriendsScreen from './screens/FriendsScreen'
import RaceModeSelect from './screens/RaceModeSelect'
import LobbyScreen from './screens/LobbyScreen'
import GuestUpgradeScreen from './screens/GuestUpgradeScreen'
import { supabase } from './lib/supabaseClient'

function App() {
  // After email verification, Supabase returns to this URL.
  // Open the account-upgrade screen so the guest can finish setting their password.
  const [screen, setScreen] = useState(() => {
    const params = new URLSearchParams(window.location.search)

    return params.get('guestUpgrade') === '1'
      ? 'guest-upgrade'
      : 'welcome'
  })

  // storing the racer's name that is from the sign-in 
  const [racerName, setRacerName] = useState('')
  const [hasUnclaimedRewards, setHasUnclaimedRewards] = useState(false)
  const [hasIncomingFriendRequests, setHasIncomingFriendRequests] = useState(false)
  const [friendRequestsError, setFriendRequestsError] = useState('')

  // Which pathway the player picked in the garage: 'race' | 'roam'
  const [driveMode, setDriveMode] = useState('roam')
  const [multiplayerLobby, setMultiplayerLobby] = useState(null)
  const [friendsReturnTo, setFriendsReturnTo] = useState('profile')

  // True when the current Supabase user is anonymous.
  const [isGuest, setIsGuest] = useState(false)

  // Remember where to return after account creation.
  // This lets a guest return to the multiplayer lobby they were using if they chose to create an account there.
  const [upgradeReturnTo, setUpgradeReturnTo] = useState(
    () => sessionStorage.getItem('guestUpgradeReturnTo') || 'guest'
  )

  // Keep the guest flag synchronized with Supabase Auth.
  useEffect(() => {
    let mounted = true

    supabase.auth.getUser().then(({ data }) => {
      if (mounted) {
        setIsGuest(Boolean(data.user?.is_anonymous))
      }
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsGuest(Boolean(session?.user?.is_anonymous))
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (screen !== 'profile' || isGuest) return undefined

    let active = true
    async function refreshIncomingFriendRequests() {
      try {
        const { data, error } = await supabase.rpc('list_my_friends')
        if (!active) return

        if (error) {
          setFriendRequestsError(error.message)
          return
        }

        setHasIncomingFriendRequests(
          (data || []).some((friend) => friend.request_direction === 'incoming')
        )
        setFriendRequestsError('')
      } catch (error) {
        if (active) setFriendRequestsError(error.message || 'Could not load friend requests.')
      }
    }

    refreshIncomingFriendRequests()
    const intervalId = window.setInterval(refreshIncomingFriendRequests, 30000)
    window.addEventListener('focus', refreshIncomingFriendRequests)

    return () => {
      active = false
      window.clearInterval(intervalId)
      window.removeEventListener('focus', refreshIncomingFriendRequests)
    }
  }, [screen, isGuest])

  // Create or resume an anonymous guest session.
  async function startGuestSession() {
    const { data: existingData } = await supabase.auth.getUser()

    let user = existingData?.user

    // Reuse an existing anonymous session if one is active.
    // Don't reuse a permanent account as a guest session.
    if (!user?.is_anonymous) {
      if (user) {
        await supabase.auth.signOut()
      }

      const { data, error } = await supabase.auth.signInAnonymously({
        options: {
          data: {
            racer_name: 'Guest Racer',
          },
        },
      })

      if (error) {
        throw error
      }

      user = data.user
    }

    setIsGuest(true)
    setRacerName(user?.user_metadata?.racer_name || 'Guest Racer')
    setHasUnclaimedRewards(false)
    setHasIncomingFriendRequests(false)
    setFriendRequestsError('')
    setDriveMode('roam')
    setScreen('guest')
  }

  // Open the guest-to-account upgrade screen.
  function beginGuestUpgrade(returnTo) {
    sessionStorage.setItem('guestUpgradeReturnTo', returnTo)
    setUpgradeReturnTo(returnTo)
    setScreen('guest-upgrade')
  }

  // Reset temporary guest progress when they choose to
  // continue without saving their SpeedBucks.
  async function discardGuestProgress() {
    const { error } = await supabase.rpc('reset_guest_session_progress')

    if (error) {
      throw error
    }

    setDriveMode('roam')
    setScreen('guest')
  }


  // login / sign-up screen
  if (screen === 'login') {
    return (
      <LoginScreen
        onLogin={async (user) => {
          setIsGuest(false)
          setHasIncomingFriendRequests(false)
          setFriendRequestsError('')
          const { data: rewardStatus } = await supabase.rpc('record_login_reward')
          setHasUnclaimedRewards(
            rewardStatus?.pending_login_reward > 0 ||
              rewardStatus?.pending_weekly_login_reward > 0 ||
              rewardStatus?.pending_daily_quest_reward > 0 ||
              rewardStatus?.pending_weekly_quest_reward > 0
          )
          setRacerName(user.user_metadata?.racer_name || user.email || '')
          setScreen('profile')}}
        onGuest={startGuestSession}
        onBack={() => setScreen('welcome')}
      />
    )
  }
  
  // profile screen
  if (screen === 'profile') {
    return (
      <ProfileScreen
        initialName={racerName}
        onRewards={() => setScreen('rewards')}
        onFriends={() => {
          setFriendsReturnTo('profile')
          setScreen('friends')
        }}
        onUnclaimedChange={setHasUnclaimedRewards}
        hasIncomingFriendRequests={hasIncomingFriendRequests}
        friendRequestsError={friendRequestsError}
        onLogout={async () => {
          await supabase.auth.signOut()
          setIsGuest(false)
          setRacerName('')
          setHasUnclaimedRewards(false)
          setHasIncomingFriendRequests(false)
          setFriendRequestsError('')
          setScreen('welcome')
        }}

        // The player finishes customizing, picks a pathway, then goes to PlayerHome.
        onContinue={(mode) => {
          setDriveMode(mode)
          if (mode === 'race') {
            setScreen('race-mode')
          } else {
            setScreen('player')
          }
        }}

      />
    )
  }

  if (screen === 'friends') {
    return <FriendsScreen onBack={() => setScreen(friendsReturnTo)} />
  }

  // GUEST PATHWAY SELECTION
  if (screen === 'guest') {
    return (
      <GuestHome
        isGuest={isGuest}
        onSelect={(mode) => {
          setDriveMode(mode)

          if (mode === 'race') {
            setScreen('race-mode')
          } else {
            setScreen('player')
          }
        }}
        onBack={async () => {
          if (isGuest) {
            // An explicit exit ends the anonymous session.
            // Reset first so its temporary wallet is discarded.
            await discardGuestProgress()
            await supabase.auth.signOut()
            setIsGuest(false)
          }

          setScreen(isGuest ? 'welcome' : 'profile')
        }}
      />
    )
  }

  // single player or multiplayer
  if (screen === 'race-mode') {
    return (
      <RaceModeSelect
        onSelect={(raceMode) => {
          if (raceMode === 'single') {
            setMultiplayerLobby(null)
            setDriveMode('race')
            setScreen('player')
          } else {
            setMultiplayerLobby(null)
            setScreen('multiplayer')
          }
        }}
        onBack={() => {setScreen(isGuest ? 'guest' : 'profile')}}
      />
    )
  }

  // multiplayer lobby
  if (screen === 'multiplayer') {
    return (
      <LobbyScreen
        playerName={isGuest ? 'Guest Racer' : racerName.trim() || 'Racer'}
        isGuest={isGuest}
        onCreateAccount={() => beginGuestUpgrade('multiplayer')}
        onFriends={() => {
          setFriendsReturnTo('multiplayer')
          setScreen('friends')
        }}
        onBack={() => setScreen(isGuest ? 'guest' : 'race-mode')}
        onStart={(lobby) => {
          setMultiplayerLobby(lobby)
          setDriveMode('race')
          setScreen('player')
        }}
      />
    )
  }

  // race / roam gameplay
  if (screen === 'player') {
    return (
      <PlayerHome
        onBack={() => {
          setMultiplayerLobby(null)
          setScreen('profile')
        }}
        hasUnclaimedRewards={hasUnclaimedRewards}
        mode={driveMode}
        multiplayerLobby={multiplayerLobby}
        playerName={isGuest ? 'Guest Racer' : racerName.trim() || 'Racer'}
        isGuest={isGuest}
        onCreateAccount={() => beginGuestUpgrade('guest')}
        onGuestContinue={discardGuestProgress}
      />
    )
  }

  // GUEST ACCOUNT UPGRADE
  if (screen === 'guest-upgrade') {
    return (
      <GuestUpgradeScreen
        onBack={() => {
          const returnTo =
            sessionStorage.getItem('guestUpgradeReturnTo') ||
            upgradeReturnTo ||
            'guest'

          window.history.replaceState({}, '', window.location.pathname)
          setScreen(returnTo)
        }}
        onComplete={(name) => {
          const returnTo =
            sessionStorage.getItem('guestUpgradeReturnTo') ||
            upgradeReturnTo ||
            'guest'

          sessionStorage.removeItem('guestUpgradeReturnTo')

          setUpgradeReturnTo(returnTo)
          setIsGuest(false)
          setRacerName(name)

          window.history.replaceState({}, '', window.location.pathname)

          // After upgrading, let the player choose what to play next.
          // If they came from multiplayer, LobbyScreen can restore the previously active lobby.
          setScreen(returnTo)
        }}
      />
    )
  }


  if (screen === 'rewards') {
    return (
      <RewardsScreen
        onBack={() => setScreen('profile')}
        onUnclaimedChange={setHasUnclaimedRewards}
      />
    )
  }

  // welcome
  return <WelcomeScreen onPlay={() => setScreen('login')} />
}

export default App
