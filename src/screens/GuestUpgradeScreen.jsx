import { useState } from 'react'
import TrackBackdrop from '../components/TrackBackdrop'
import { supabase } from '../lib/supabaseClient'
import './WelcomeScreen.css'

// Upgrade the existing anonymous user rather than creating a separate account that would lose the guest's progress.
function GuestUpgradeScreen({ onBack, onComplete }) {
  const verificationReturn =
    new URLSearchParams(window.location.search).get('guestUpgrade') === '1'

  // After the email verification link returns to the app, ask the player to enter a password.
  const [step, setStep] = useState(
    verificationReturn ? 'password' : 'details'
  )

  const [racerName, setRacerName] = useState(
    localStorage.getItem('guestUpgradeName') || ''
  )

  const [email, setEmail] = useState(
    localStorage.getItem('guestUpgradeEmail') || ''
  )

  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  // First, attach an email to the existing anonymous account.
  async function sendVerification(event) {
    event.preventDefault()
    setError('')
    setMessage('')

    const name = racerName.trim()
    const normalizedEmail = email.trim()

    if (name.length < 2 || name.length > 24) {
      setError('Racer name must be between 2 and 24 characters.')
      return
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError('Enter a valid email address.')
      return
    }

    setBusy(true)

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser()

      if (authError || !authData.user) {
        throw new Error('Your guest session could not be found.')
      }

      const currentUser = authData.user

      // If the email was already verified, go directly to password setup.
      if (
        currentUser.email?.toLowerCase() === normalizedEmail.toLowerCase() &&
        currentUser.email_confirmed_at
      ) {
        setStep('password')
        return
      }

      if (!currentUser.is_anonymous) {
        throw new Error(
          'This session is not an anonymous guest account. Please return to the game.'
        )
      }

      // Save these non-secret values so the form can recover after the verification link returns to the app.
      localStorage.setItem('guestUpgradeName', name)
      localStorage.setItem('guestUpgradeEmail', normalizedEmail)

      const { error: updateError } = await supabase.auth.updateUser(
        {
          email: normalizedEmail,
          data: { racer_name: name },
        },
        {
          emailRedirectTo: `${window.location.origin}/?guestUpgrade=1`,
        }
      )

      if (updateError) {
        throw updateError
      }

      setStep('verify')

      setMessage(
        'Check your email and verify the address. Return to this app afterward to set your password. Your guest progress remains attached to this account.'
      )
    } catch (err) {
      setError(err.message || 'Could not start account creation.')
    } finally {
      setBusy(false)
    }
  }

  // Check whether the player has verified their email.
  async function checkVerification() {
    setError('')
    setMessage('')

    const { data, error: authError } = await supabase.auth.getUser()

    if (authError || !data.user) {
      setError('Your session could not be verified. Please try again.')
      return
    }

    const user = data.user

    if (
      user.email?.toLowerCase() !== email.trim().toLowerCase() ||
      !user.email_confirmed_at
    ) {
      setError(
        'Your email is not verified yet. Open the verification link from your inbox first.'
      )
      return
    }

    setStep('password')
  }

  // Once the email is verified, set a password and save the racer name to the existing profile row.
  async function finishUpgrade(event) {
    event.preventDefault()
    setError('')
    setMessage('')

    if (password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }

    setBusy(true)

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser()

      if (authError || !authData.user) {
        throw new Error('Your account session could not be found.')
      }

      const user = authData.user
      const name = racerName.trim()

      if (
        user.email?.toLowerCase() !== email.trim().toLowerCase() ||
        !user.email_confirmed_at
      ) {
        throw new Error(
          'Verify your email before setting the account password.'
        )
      }

      // Upgrade the identity that's already associated with the guest data.
      const { error: passwordError } = await supabase.auth.updateUser({
        password,
        data: { racer_name: name },
      })

      if (passwordError) {
        throw passwordError
      }

      // Update the profile row created when the guest session began.
      const { error: profileError } = await supabase
        .from('profiles')
        .update({ racer_name: name })
        .eq('user_id', user.id)

      if (profileError) {
        throw profileError
      }

      localStorage.removeItem('guestUpgradeName')
      localStorage.removeItem('guestUpgradeEmail')

      await onComplete(name)
    } catch (err) {
      setError(err.message || 'Could not finish account creation.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="welcome login-screen">
      <TrackBackdrop />

      <section className="auth-card">
        <div className="flag-strip" aria-hidden="true" />

        <div className="auth-body">
          <button
            type="button"
            className="back-link"
            onClick={onBack}
          >
            Back to game
          </button>

          <p className="eyebrow">SAVE YOUR PROGRESS</p>

          <h2>Create your account</h2>

          <p className="subtitle">
            Keep your SpeedBucks, tires, and racer profile.
          </p>

          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}

          {message && (
            <p role="status">
              {message}
            </p>
          )}

          {step === 'details' && (
            <form className="auth-form" onSubmit={sendVerification}>
              <div className="field">
                <label htmlFor="upgrade-racer-name">Racer name</label>
                <input
                  id="upgrade-racer-name"
                  value={racerName}
                  onChange={(event) => setRacerName(event.target.value)}
                  maxLength={24}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="upgrade-email">Email</label>
                <input
                  id="upgrade-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy}
              >
                {busy ? 'Sending...' : 'Verify email'}
              </button>
            </form>
          )}

          {step === 'verify' && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={checkVerification}
            >
              I've verified my email
            </button>
          )}

          {step === 'password' && (
            <form className="auth-form" onSubmit={finishUpgrade}>
              <div className="field">
                <label htmlFor="upgrade-password">Create a password</label>
                <input
                  id="upgrade-password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={6}
                  required
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy}
              >
                {busy ? 'Saving...' : 'Save account & progress'}
              </button>
            </form>
          )}
        </div>
      </section>
    </main>
  )
}

export default GuestUpgradeScreen
