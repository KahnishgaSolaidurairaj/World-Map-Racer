import { useEffect, useState } from 'react'
import TrackBackdrop from '../components/TrackBackdrop'
import { supabase } from '../lib/supabaseClient'
import './RewardsScreen.css'

const loginRewards = [
  { day: 1, amount: 100 },
  { day: 2, amount: 150 },
  { day: 3, amount: 200 },
  { day: 4, amount: 300 },
]

const dailyQuests = [
  { target: 1, amount: 50, label: 'First lap' },
  { target: 3, amount: 200, label: 'Three-race run' },
  { target: 5, amount: 400, label: 'Five-race push' },
  {
    target: 1,
    amount: 100,
    label: 'Multiplayer finisher',
    description: 'Finish 1 multiplayer race',
    key: 'daily_multiplayer_races',
  },
  {
    target: 1,
    amount: 500,
    label: 'Multiplayer winner',
    description: 'Finish 1st place in a multiplayer race',
    key: 'daily_multiplayer_wins',
  },
]

const weeklyQuests = [
  { target: 5, amount: 1000, label: 'Login days', key: 'weekly_login_days' },
  { target: 10, amount: 1000, label: 'Daily quests finished', key: 'weekly_daily_quests' },
  { target: 50, amount: 2000, label: 'Games played', key: 'weekly_games' },
  {
    target: 10,
    amount: 1000,
    label: 'Multiplayer finisher',
    description: 'Finish 10 multiplayer races',
    key: 'weekly_multiplayer_races',
  },
  {
    target: 5,
    amount: 2500,
    label: 'Multiplayer champion',
    description: 'Finish 1st place in 5 multiplayer races',
    key: 'weekly_multiplayer_wins',
  },
]

function RewardsScreen({ onBack, onUnclaimedChange }) {
  const [activeTab, setActiveTab] = useState('login')
  const [balance, setBalance] = useState(0)
  const [progress, setProgress] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let isMounted = true

    async function loadRewards() {
      const { data: authData, error: authError } = await supabase.auth.getUser()

      if (authError || !authData.user) {
        if (isMounted) {
          setError(authError?.message || 'Please sign in to view rewards.')
          setLoading(false)
        }
        return
      }

      const { data: loginData, error: loginError } = await supabase.rpc(
        'record_login_reward'
      )

      const [profileResult, progressResult] = await Promise.all([
        supabase
          .from('profiles')
          .select('speed_bucks')
          .eq('user_id', authData.user.id)
          .single(),
        supabase
          .from('reward_progress')
            .select('login_streak, daily_games, daily_multiplayer_races, daily_multiplayer_wins, weekly_login_days, weekly_daily_quests, weekly_games, weekly_multiplayer_races, weekly_multiplayer_wins, pending_login_reward, pending_weekly_login_reward, pending_daily_quest_reward, pending_weekly_quest_reward')
          .eq('user_id', authData.user.id)
          .single(),
      ])

      if (loginError || profileResult.error || progressResult.error) {
        if (isMounted) {
          setError(
            loginError?.message ||
              profileResult.error?.message ||
              progressResult.error?.message ||
              'Could not load rewards.'
          )
          setLoading(false)
        }
        return
      }

      if (isMounted) {
        setBalance(profileResult.data.speed_bucks)
        setProgress({ ...progressResult.data, ...loginData })
        onUnclaimedChange(
          loginData.pending_login_reward > 0 ||
            loginData.pending_weekly_login_reward > 0 ||
            loginData.pending_daily_quest_reward > 0 ||
            loginData.pending_weekly_quest_reward > 0
        )
        setLoading(false)
      }
    }

    loadRewards()

    return () => {
      isMounted = false
    }
  }, [onUnclaimedChange])

  async function claimAllRewards() {
    const pendingRewards = [
      pendingLoginReward > 0
        ? { type: 'login', progressKey: 'pending_login_reward' }
        : null,
      pendingWeeklyLoginReward > 0
        ? { type: 'weekly_login', progressKey: 'pending_weekly_login_reward' }
        : null,
      progress?.pending_daily_quest_reward > 0
        ? { type: 'daily_quests', progressKey: 'pending_daily_quest_reward' }
        : null,
      progress?.pending_weekly_quest_reward > 0
        ? { type: 'weekly_quests', progressKey: 'pending_weekly_quest_reward' }
        : null,
    ].filter((reward) => reward !== null)

    if (pendingRewards.length === 0) {
      return
    }

    setError('')
    const remainingRewards = new Set(pendingRewards.map((reward) => reward.progressKey))
    let claimedAmount = 0

    for (const reward of pendingRewards) {
      const { data, error: claimError } = await supabase.rpc('claim_reward', {
        requested_reward_type: reward.type,
      })

      if (claimError) {
        setError(claimError.message)
        break
      }

      claimedAmount += data.amount
      remainingRewards.delete(reward.progressKey)
    }

    if (claimedAmount > 0) {
      setBalance((currentBalance) => currentBalance + claimedAmount)
      setProgress((currentProgress) => ({
        ...currentProgress,
        ...Object.fromEntries(
          pendingRewards
            .filter((reward) => !remainingRewards.has(reward.progressKey))
            .map((reward) => [reward.progressKey, 0])
        ),
      }))
    }

    onUnclaimedChange(remainingRewards.size > 0)
  }

  function rewardStatus(amount, unlocked) {
    return unlocked ? `+${amount} SB` : `${amount} SB`
  }

  const streak = progress?.login_streak || 0
  const dailyGames = progress?.daily_games || 0
  const pendingLoginReward = progress?.pending_login_reward || 0
  const pendingWeeklyLoginReward = progress?.pending_weekly_login_reward || 0
  const pendingQuestRewards =
    (progress?.pending_daily_quest_reward || 0) +
    (progress?.pending_weekly_quest_reward || 0)

  return (
    <main className="rewards-screen">
      <TrackBackdrop />

      <section className="rewards-card">
        <div className="flag-strip" aria-hidden="true" />

        <div className="rewards-body">
          <header className="rewards-header">
            <button type="button" className="rewards-back" onClick={onBack}>
              Back to home
            </button>
            <div className="rewards-balance">
              <span aria-hidden="true">$</span>
              {loading ? '...' : balance} SB
            </div>
          </header>

          <div className="rewards-intro">
            <p className="rewards-eyebrow">SPEEDBUCKS REWARDS</p>
            <h1>Keep your engine warm.</h1>
            <p>Log in every day and stack rewards while the track comes alive.</p>
          </div>

          <nav className="rewards-tabs" aria-label="Rewards categories">
            <button
              type="button"
              className={activeTab === 'login' ? 'active' : ''}
              onClick={() => setActiveTab('login')}
            >
              Login streak
            </button>
            <button
              type="button"
              className={activeTab === 'daily' ? 'active' : ''}
              onClick={() => setActiveTab('daily')}
            >
              Daily quests
            </button>
            <button
              type="button"
              className={activeTab === 'weekly' ? 'active' : ''}
              onClick={() => setActiveTab('weekly')}
            >
              Weekly quests
            </button>
          </nav>

          {error && <p className="rewards-error" role="alert">{error}</p>}

          {!loading && !error && activeTab === 'login' && (
            <section className="reward-panel">
              <div className="panel-heading">
                <div>
                  <p className="panel-kicker">CURRENT STREAK</p>
                  <h2>{streak} day{streak === 1 ? '' : 's'}</h2>
                </div>
                <span className="panel-note">Claim when you are ready</span>
              </div>

              <div className="login-reward-grid">
                {loginRewards.map((reward) => {
                  const unlocked = streak >= reward.day
                  return (
                    <article className={`reward-tile ${unlocked ? 'unlocked' : ''}`} key={reward.day}>
                      <span className="tile-day">DAY {reward.day}</span>
                      <strong>{rewardStatus(reward.amount, unlocked)}</strong>
                      <span>{unlocked ? 'Earned' : 'Keep logging in'}</span>
                    </article>
                  )
                })}
              </div>

              <div className="streak-cap">
                <span>Day 4 and beyond</span>
                <strong>300 SB</strong>
                <span>Maximum daily login reward</span>
              </div>

            </section>
          )}

          {!loading && !error && activeTab === 'daily' && (
            <section className="reward-panel">
              <div className="panel-heading">
                <div>
                  <p className="panel-kicker">TODAY&apos;S GARAGE RUN</p>
                  <h2>{progress?.daily_multiplayer_races || 0} multiplayer races finished</h2>
                </div>
                <span className="panel-note">Finish races to unlock rewards</span>
              </div>

              <div className="quest-list">
                {dailyQuests.map((quest) => {
                  const value = quest.key ? progress?.[quest.key] || 0 : dailyGames
                  const complete = Boolean(quest.key && value >= quest.target)
                  return (
                    <article
                      className={`quest-row ${complete ? 'complete-quest' : 'locked-quest'}`}
                      key={quest.key || quest.label}
                    >
                      <div className="quest-copy">
                        <span className="quest-icon">{complete ? '✓' : quest.target}</span>
                        <div>
                          <strong>{quest.label}</strong>
                          <span>
                            {quest.key
                              ? `${quest.description} · ${value} / ${quest.target}${complete ? ' complete' : ''}`
                              : `Play ${quest.target} game${quest.target === 1 ? '' : 's'}`}
                          </span>
                        </div>
                      </div>
                      <span className="quest-reward">+{quest.amount} SB</span>
                    </article>
                  )
                })}
              </div>
            </section>
          )}

          {!loading && !error && activeTab === 'weekly' && (
            <section className="reward-panel">
              <div className="panel-heading">
                <div>
                  <p className="panel-kicker">THIS WEEK</p>
                  <h2>Long-haul rewards</h2>
                </div>
                <span className="panel-note">Resets every Monday</span>
              </div>

              <div className="quest-list">
                {weeklyQuests.map((quest) => {
                  const value = progress?.[quest.key] || 0
                  const complete = value >= quest.target
                  return (
                    <article className={`quest-row ${complete ? 'complete-quest' : 'locked-quest'}`} key={quest.key}>
                      <div className="quest-copy">
                        <span className="quest-icon">{complete ? '✓' : quest.target}</span>
                        <div>
                          <strong>{quest.label}</strong>
                          <span>
                            {quest.description
                              ? `${quest.description} · ${value} / ${quest.target} complete`
                              : `${value} / ${quest.target} complete`}
                          </span>
                        </div>
                      </div>
                      <span className="quest-reward">+{quest.amount} SB</span>
                    </article>
                  )
                })}
              </div>

            </section>
          )}

          <button
            type="button"
            className="rewards-drive-button"
            onClick={claimAllRewards}
            disabled={pendingLoginReward === 0 && pendingWeeklyLoginReward === 0 && pendingQuestRewards === 0}
          >
            Claim all rewards
          </button>
        </div>
      </section>
    </main>
  )
}

export default RewardsScreen
