import { useState } from 'react'
import TrackBackdrop from '../components/TrackBackdrop'
import { supabase } from '../lib/supabaseClient'
import './WelcomeScreen.css'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function LoginScreen({ onLogin, onGuest, onBack }) {
  const [mode, setMode] = useState('signIn')
  const [form, setForm] = useState({ racerName: '', email: '', password: '' })
  const [errors, setErrors] = useState({})

  const isSignUp = mode === 'signUp'

  function switchMode(next) {
    setMode(next)
    setErrors({})
  }

  function update(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  function validate() {
    const next = {}

    if (isSignUp && form.racerName.trim().length < 2) {
      next.racerName = 'Pick a racer name with at least 2 characters.'
    }
    if (!EMAIL_RE.test(form.email.trim())) {
      next.email = 'Enter a valid email address.'
    }
    if (form.password.length < 6) {
      next.password = 'Password must be at least 6 characters.'
    }

    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!validate()) return

    setErrors({})

    const result = isSignUp
      ? await supabase.auth.signUp({
          email: form.email.trim(),
          password: form.password,
          options: {
            data: { racer_name: form.racerName.trim() },
          },
        })
      : await supabase.auth.signInWithPassword({
          email: form.email.trim(),
          password: form.password,
        })

    if (result.error) {
      setErrors({ form: result.error.message })
      return
    }

    if (!result.data.session) {
      setErrors({ form: 'Account created. Check your email to confirm it, then sign in.' })
      return
    }

    onLogin(result.data.user)
  }

  // Create a guest session and display an error if it fails.
  async function handleGuestClick() {
    setErrors({})

    try {
      await onGuest()
    } catch (error) {
      setErrors({
        form: error.message || 'Could not start a guest session.',
      })
    }
  }

  return (
    <main className="welcome login-screen">
      <TrackBackdrop />

      <section className="auth-card">
        <div className="flag-strip" aria-hidden="true" />

        <div className="auth-body">
          <button type="button" className="back-link" onClick={onBack}>
            Back to welcome
          </button>

          <h2>{isSignUp ? 'Create your garage' : 'Welcome back, racer'}</h2>
          <p className="subtitle">
            {isSignUp
              ? 'Sign up to keep your Speedbucks, streak and car mods.'
              : 'Sign in to pick up your streak where you left off.'}
          </p>

          <div className="tabs" role="tablist" aria-label="Account options">
            <button
              type="button"
              role="tab"
              aria-selected={!isSignUp}
              onClick={() => switchMode('signIn')}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isSignUp}
              onClick={() => switchMode('signUp')}
            >
              Sign up
            </button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {errors.form && (
              <p className="field-error" role="alert">
                {errors.form}
              </p>
            )}

            {isSignUp && (
              <div className="field">
                <label htmlFor="racerName">Racer name</label>
                <input
                  id="racerName"
                  name="racerName"
                  type="text"
                  autoComplete="nickname"
                  placeholder="Firstname Lastname"
                  value={form.racerName}
                  onChange={(event) => update('racerName', event.target.value)}
                  aria-invalid={Boolean(errors.racerName)}
                  aria-describedby={errors.racerName ? 'racerName-error' : undefined}
                />
                {errors.racerName && (
                  <p className="field-error" id="racerName-error" role="alert">
                    {errors.racerName}
                  </p>
                )}
              </div>
            )}

            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={form.email}
                onChange={(event) => update('email', event.target.value)}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'email-error' : undefined}
              />
              {errors.email && (
                <p className="field-error" id="email-error" role="alert">
                  {errors.email}
                </p>
              )}
            </div>

            <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete={isSignUp ? 'new-password' : 'current-password'}
                placeholder="••••••••"
                value={form.password}
                onChange={(event) => update('password', event.target.value)}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'password-error' : undefined}
              />
              {errors.password && (
                <p className="field-error" id="password-error" role="alert">
                  {errors.password}
                </p>
              )}
            </div>

            <button type="submit" className="btn btn-primary">
              {isSignUp ? 'Create account & drive' : 'Sign in & drive'}
            </button>
          </form>

          <p className="divider">or</p>

          <button type="button" className="btn btn-ghost" onClick={handleGuestClick}>
            Continue as guest
          </button>

          <p className="guest-note">
            Guests can race and explore right away, but Speedbucks, streaks and
            car mods are not saved.
          </p>
        </div>
      </section>
    </main>
  )
}

export default LoginScreen