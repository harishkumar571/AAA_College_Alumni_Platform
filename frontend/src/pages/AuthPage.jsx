import CollegeBrand from '../components/navigation/CollegeBrand.jsx'
import {
  ArrowLeft,
  BadgeCheck,
  BriefcaseBusiness,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  LockKeyhole,
  MailCheck,
  RotateCw,
  ShieldCheck,
  UserPlus,
  UsersRound,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import Button from '../components/ui/Button.jsx'
import Input from '../components/ui/Input.jsx'
import { useAuth } from '../hooks/useAuth.js'
import api from '../services/api.js'

const OTP_STEPS = [
  { id: 'email', label: '1. Email Check' },
  { id: 'otp', label: '2. Verify Code' },
  { id: 'details', label: '3. Profile & Password' },
]

const DIRECT_STEPS = [
  { id: 'email', label: '1. Email Check' },
  { id: 'details', label: '2. Profile & Password' },
]

function AuthFrame({ children, mode }) {
  return (
    <main className="auth-page page-enter">
      <div className="auth-frame">
        <aside className="auth-aside">
          <CollegeBrand />
          <div className="auth-aside__copy">
            <span className="auth-aside__eyebrow">A familiar place to begin again</span>
            <h1>{mode === 'login' ? 'Your community is just a sign-in away.' : 'The connection keeps growing.'}</h1>
            <p>Find the people, guidance and opportunities that bring your college community closer.</p>
            <div className="auth-aside__benefit">
              <span><UsersRound size={18} /></span>
              <p>
                <strong>Stay connected</strong>
                <small>Across classes, careers and chapters</small>
              </p>
            </div>
            <div className="auth-aside__benefit">
              <span><ShieldCheck size={18} /></span>
              <p>
                <strong>Students, alumni &amp; staff</strong>
                <small>Built for networking, careers and campus life</small>
              </p>
            </div>
          </div>
          <div className="auth-aside__footer">Rooted here. Ready for anywhere.</div>
        </aside>
        <section className="auth-panel">
          <Link className="auth-back" to="/">
            <ArrowLeft size={15} /> Back to home
          </Link>
          {children}
        </section>
      </div>
    </main>
  )
}

function AuthPageInner({ mode }) {
  const { user, login, register } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const isLogin = mode === 'login'

  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  // Registration configuration fetched from backend
  const [openRegistration, setOpenRegistration] = useState(true)
  const [otpRequired, setOtpRequired] = useState(false)
  const [configLoaded, setConfigLoaded] = useState(isLogin)

  // Login state
  const [loginPassword, setLoginPassword] = useState('')

  // Registration state
  const [step, setStep] = useState('email')
  const [selectedRole, setSelectedRole] = useState('STUDENT')
  const [email, setEmail] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const [verificationToken, setVerificationToken] = useState('')
  const [assignedRole, setAssignedRole] = useState('')
  const [fullName, setFullName] = useState('')
  const [department, setDepartment] = useState('')
  const [graduationYear, setGraduationYear] = useState('')
  const [company, setCompany] = useState('')
  const [jobTitle, setJobTitle] = useState('')
  const [headline, setHeadline] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  useEffect(() => {
    if (isLogin) return undefined
    let active = true
    api.get('/auth/registration/config')
      .then(({ data }) => {
        if (!active) return
        setOpenRegistration(data?.openRegistration !== false)
        setOtpRequired(Boolean(data?.otpRequired))
      })
      .catch(() => {
        if (active) {
          setOpenRegistration(true)
          setOtpRequired(false)
        }
      })
      .finally(() => {
        if (active) setConfigLoaded(true)
      })
    return () => { active = false }
  }, [isLogin])

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [cooldown])

  const strength = useMemo(
    () =>
      [
        password.length >= 10,
        /[A-Z]/.test(password) && /[a-z]/.test(password),
        /\d/.test(password),
        /[^A-Za-z0-9]/.test(password),
      ].filter(Boolean).length,
    [password],
  )

  if (user) return <Navigate to="/dashboard" replace />

  async function handleLoginSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    const formData = new FormData(event.currentTarget)
    const payload = Object.fromEntries(formData.entries())
    try {
      await login({ email: payload.email, password: payload.password })
      toast.success('Welcome back.')
      navigate(location.state?.from?.pathname || '/dashboard', { replace: true })
    } catch (submitError) {
      setError(submitError.response?.data?.error || 'We could not complete that request. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  async function requestVerificationCode(targetEmail) {
    const normalized = targetEmail.trim().toLowerCase()
    setSubmitting(true)
    setError('')
    setInfo('')
    try {
      await api.get('/auth/csrf')
      const { data } = await api.post('/auth/registration/request-otp', { email: normalized })
      setEmail(normalized)
      setCooldown(data.cooldownSeconds ?? 60)
      setStep('otp')
      setInfo(data.message || 'Verification code sent. Enter the 6-digit code to verify email ownership.')
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to verify college email eligibility right now.')
    } finally {
      setSubmitting(false)
    }
  }

  async function checkDirectEligibility(targetEmail) {
    const normalized = targetEmail.trim().toLowerCase()
    setSubmitting(true)
    setError('')
    setInfo('')
    try {
      await api.get('/auth/csrf')
      const { data } = await api.post('/auth/registration/check-eligibility', { email: normalized })
      setEmail(normalized)
      if (data.otpRequired) {
        setOtpRequired(true)
        await requestVerificationCode(normalized)
        return
      }
      setAssignedRole(data.assignedRole)
      setStep('details')
      toast.success('College email confirmed. Complete your profile below.')
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to verify college email eligibility right now.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleEmailStepSubmit(event) {
    event.preventDefault()
    if (!email.trim()) {
      setError('Enter your college-authorized email address.')
      return
    }
    if (!otpRequired) {
      await checkDirectEligibility(email)
      return
    }
    await requestVerificationCode(email)
  }

  async function handleOtpStepSubmit(event) {
    event.preventDefault()
    const cleanCode = otpCode.trim()
    if (!/^\d{6}$/.test(cleanCode)) {
      setError('Enter the 6-digit verification code sent to your email.')
      return
    }
    setSubmitting(true)
    setError('')
    setInfo('')
    try {
      await api.get('/auth/csrf')
      const { data } = await api.post('/auth/registration/verify-otp', { email, code: cleanCode })
      setVerificationToken(data.verificationToken)
      setAssignedRole(data.assignedRole)
      setStep('details')
      toast.success('Email ownership verified.')
    } catch (verifyError) {
      setError(verifyError.response?.data?.error || 'Invalid or expired verification code.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRegistrationSubmit(event) {
    event.preventDefault()
    setError('')
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setSubmitting(true)
    try {
      const normalizedEmail = email.trim().toLowerCase()
      const createdUser = await register({
        email: normalizedEmail,
        name: fullName.trim(),
        password,
        ...(openRegistration ? { role: selectedRole } : {}),
        ...(verificationToken ? { verificationToken } : {}),
        ...(department.trim() ? { department: department.trim() } : {}),
        ...(graduationYear.trim() && selectedRole !== 'STAFF' ? { graduationYear: Number(graduationYear) } : {}),
        ...(selectedRole === 'ALUMNI' && company.trim() ? { company: company.trim() } : {}),
        ...(selectedRole !== 'STUDENT' && jobTitle.trim() ? { jobTitle: jobTitle.trim() } : {}),
        ...(headline.trim() ? { headline: headline.trim() } : {}),
      })
      const roleGreeting = createdUser?.role === 'ALUMNI'
        ? 'Your alumni account is ready.'
        : createdUser?.role === 'STAFF'
          ? 'Your staff account is ready.'
          : 'Your student account is ready.'
      toast.success(roleGreeting)
      navigate(location.state?.from?.pathname || '/dashboard', { replace: true })
    } catch (registerError) {
      setError(registerError.response?.data?.error || 'We could not complete your registration. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  function resetToEmailStep() {
    setStep('email')
    setOtpCode('')
    setVerificationToken('')
    setAssignedRole('')
    setError('')
    setInfo('')
  }

  const steps = otpRequired ? OTP_STEPS : DIRECT_STEPS
  const headingTitle = isLogin
    ? 'Log in to your network'
    : openRegistration
      ? 'Create your account'
      : step === 'email'
        ? 'Verify college eligibility'
        : step === 'otp'
          ? 'Verify email ownership'
          : 'Complete your profile'

  const headingSubtitle = isLogin
    ? 'Pick up where your community left off.'
    : openRegistration
      ? 'Choose your role and join the AAACET alumni and campus community.'
      : step === 'email'
        ? 'Enter the email address authorized by college administration.'
        : step === 'otp'
          ? `Enter the 6-digit verification code sent to ${email}.`
          : 'Review your assigned role and set your account password.'

  return (
    <AuthFrame mode={mode}>
      <div className="auth-heading">
        <span className="auth-heading__icon">
          {isLogin ? <LockKeyhole size={19} /> : openRegistration ? <UserPlus size={19} /> : step === 'otp' ? <KeyRound size={19} /> : <MailCheck size={19} />}
        </span>
        <p className="section-heading__eyebrow">{isLogin ? 'Welcome back' : 'Member Registration'}</p>
        <h2>{headingTitle}</h2>
        <p>{headingSubtitle}</p>
      </div>

      {!isLogin && !openRegistration && (
        <ol
          className="auth-steps"
          style={{ gridTemplateColumns: `repeat(${steps.length}, 1fr)` }}
          aria-label="Registration steps"
        >
          {steps.map((item, idx) => {
            const currentIdx = steps.findIndex((s) => s.id === step)
            const stateClass =
              idx < currentIdx ? 'auth-step--done' : idx === currentIdx ? 'auth-step--active' : ''
            return (
              <li key={item.id} className={`auth-step ${stateClass}`.trim()}>
                {item.label}
              </li>
            )
          })}
        </ol>
      )}

      {isLogin ? (
        <form className="auth-form" onSubmit={handleLoginSubmit}>
          <Input label="College email" name="email" type="email" autoComplete="email" placeholder="you@example.edu" maxLength={254} required />
          <div className="password-field">
            <Input
              label="Password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              minLength={10}
              maxLength={72}
              required
              value={loginPassword}
              onChange={(event) => setLoginPassword(event.target.value)}
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowPassword((shown) => !shown)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          <div className="auth-forgot">
            <Link to="/forgot-password">Forgot password?</Link>
          </div>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <Button className="auth-submit" type="submit" size="large" disabled={submitting} aria-busy={submitting}>
            {submitting ? <><span className="button-spinner" /> Please wait…</> : 'Log in'}
          </Button>
        </form>
      ) : openRegistration ? (
        <form className="auth-form" onSubmit={handleRegistrationSubmit}>
          <div className="field">
            <span className="field__label">Select account type</span>
            <div className="auth-role-select" role="radiogroup" aria-label="Account type">
              {[
                { id: 'STUDENT', title: 'Student', desc: 'Current student', Icon: GraduationCap },
                { id: 'ALUMNI', title: 'Alumni', desc: 'Graduate member', Icon: UsersRound },
                { id: 'STAFF', title: 'Staff', desc: 'Faculty & staff', Icon: BriefcaseBusiness },
              ].map(({ id, title, desc, Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={selectedRole === id}
                  className={`auth-role${selectedRole === id ? ' auth-role--selected' : ''}`}
                  onClick={() => setSelectedRole(id)}
                >
                  <Icon size={18} />
                  <span>
                    <strong>{title}</strong>
                    <small>{desc}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <Input
            label="Full name"
            name="name"
            autoComplete="name"
            placeholder="Your full name"
            minLength={2}
            maxLength={100}
            required
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
          />

          <Input
            label="Email address"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@aaacet.ac.in"
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />

          <div className="auth-field-pair">
            <Input
              label="Department"
              name="department"
              placeholder="e.g. Computer Science"
              maxLength={120}
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
            />
            {selectedRole === 'STAFF' ? (
              <Input
                label="Designation"
                name="jobTitle"
                placeholder="e.g. Assistant Professor"
                maxLength={120}
                value={jobTitle}
                onChange={(event) => setJobTitle(event.target.value)}
              />
            ) : (
              <Input
                label={selectedRole === 'STUDENT' ? 'Graduation year' : 'Graduation year'}
                name="graduationYear"
                type="number"
                min={1950}
                max={2100}
                placeholder={selectedRole === 'STUDENT' ? 'e.g. 2027' : 'e.g. 2022'}
                value={graduationYear}
                onChange={(event) => setGraduationYear(event.target.value)}
              />
            )}
          </div>

          {selectedRole === 'STUDENT' && (
            <Input
              label="Current year / focus (optional)"
              name="headline"
              placeholder="e.g. 3rd Year B.E. CSE"
              maxLength={180}
              value={headline}
              onChange={(event) => setHeadline(event.target.value)}
            />
          )}

          {selectedRole === 'ALUMNI' && (
            <div className="auth-field-pair">
              <Input
                label="Current company (optional)"
                name="company"
                placeholder="e.g. Zoho Corp"
                maxLength={120}
                value={company}
                onChange={(event) => setCompany(event.target.value)}
              />
              <Input
                label="Role / profession (optional)"
                name="jobTitle"
                placeholder="e.g. Software Engineer"
                maxLength={120}
                value={jobTitle}
                onChange={(event) => setJobTitle(event.target.value)}
              />
            </div>
          )}

          <div className="password-field">
            <Input
              label="Create password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="At least 10 characters"
              minLength={10}
              maxLength={72}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowPassword((shown) => !shown)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          <div className="password-strength" aria-label={`Password strength ${strength} of 4`}>
            <span className={strength > 0 ? `strength-${strength}` : ''} />
            <span className={strength > 1 ? `strength-${strength}` : ''} />
            <span className={strength > 2 ? `strength-${strength}` : ''} />
            <span className={strength > 3 ? `strength-${strength}` : ''} />
          </div>
          <p className="password-hint">Use 10 or more characters, with a mix of case, numbers and symbols.</p>

          <Input
            label="Confirm password"
            name="confirmPassword"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Enter your password again"
            minLength={10}
            maxLength={72}
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />

          {error && <p className="auth-error" role="alert">{error}</p>}

          <Button className="auth-submit" type="submit" size="large" disabled={submitting || !configLoaded} aria-busy={submitting}>
            {submitting ? <><span className="button-spinner" /> Creating account…</> : 'Create account'}
          </Button>
          <p className="auth-terms">
            By joining, you agree to participate respectfully in the college community. Role badges denote account type.
          </p>
        </form>
      ) : step === 'email' ? (
        <form className="auth-form" onSubmit={handleEmailStepSubmit}>
          {configLoaded && !otpRequired && (
            <p className="auth-info" role="status">
              Development registration mode is active: email OTP verification is bypassed while administrator allowlist
              authorization remains enforced.
            </p>
          )}
          <Input
            label="Authorized college email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@aaacet.ac.in"
            maxLength={254}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            hint="Only email addresses authorized by college administration can create accounts."
          />
          {error && <p className="auth-error" role="alert">{error}</p>}
          <Button
            className="auth-submit"
            type="submit"
            size="large"
            disabled={submitting || !configLoaded}
            aria-busy={submitting}
          >
            {submitting
              ? <><span className="button-spinner" /> Checking access…</>
              : otpRequired
                ? 'Send verification code'
                : 'Continue registration'}
          </Button>
          <p className="auth-terms">
            If your email has not been authorized yet, please contact your college administration office.
          </p>
        </form>
      ) : step === 'otp' ? (
        <form className="auth-form" onSubmit={handleOtpStepSubmit}>
          {info && <p className="auth-info" role="status">{info}</p>}
          <Input
            label="6-digit verification code"
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            maxLength={6}
            required
            value={otpCode}
            onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
            hint="Codes expire after 10 minutes and are single-use."
          />
          {error && <p className="auth-error" role="alert">{error}</p>}
          <Button className="auth-submit" type="submit" size="large" disabled={submitting} aria-busy={submitting}>
            {submitting ? <><span className="button-spinner" /> Verifying…</> : 'Verify email code'}
          </Button>
          <div className="auth-step-actions">
            <button
              type="button"
              className="auth-link-btn"
              disabled={submitting || cooldown > 0}
              onClick={() => requestVerificationCode(email)}
            >
              <RotateCw size={14} />
              <span>{cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend verification code'}</span>
            </button>
            <button type="button" className="auth-link-btn" disabled={submitting} onClick={resetToEmailStep}>
              Use a different email
            </button>
          </div>
        </form>
      ) : (
        <form className="auth-form" onSubmit={handleRegistrationSubmit}>
          <div className="auth-assigned-role" aria-label="Assigned membership role">
            <span className="auth-assigned-role__icon">
              {assignedRole === 'ALUMNI' ? <UsersRound size={18} /> : <GraduationCap size={18} />}
            </span>
            <div>
              <strong>Assigned Role: {assignedRole === 'ALUMNI' ? 'Alumni' : 'Student'}</strong>
              <small>
                {assignedRole === 'ALUMNI'
                  ? 'Assigned by college administration · Direct community posting included'
                  : 'Assigned by college administration · Verified for ' + email}
              </small>
            </div>
            <BadgeCheck size={18} className="auth-assigned-role__badge" />
          </div>

          <Input
            label="Full name"
            name="name"
            autoComplete="name"
            placeholder="Your full name"
            minLength={2}
            maxLength={100}
            required
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
          />

          <div className="auth-field-pair">
            <Input
              label="Department (optional)"
              name="department"
              placeholder="e.g. Computer Science"
              maxLength={120}
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
            />
            <Input
              label="Graduation year (optional)"
              name="graduationYear"
              type="number"
              min={1950}
              max={2100}
              placeholder="e.g. 2024"
              value={graduationYear}
              onChange={(event) => setGraduationYear(event.target.value)}
            />
          </div>

          <Input
            label="Headline (optional)"
            name="headline"
            placeholder={assignedRole === 'ALUMNI' ? 'e.g. Software Engineer at Acme' : 'e.g. B.E. CSE Final Year'}
            maxLength={160}
            value={headline}
            onChange={(event) => setHeadline(event.target.value)}
          />

          <div className="password-field">
            <Input
              label="Create password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="At least 10 characters"
              minLength={10}
              maxLength={72}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowPassword((shown) => !shown)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          <div className="password-strength" aria-label={`Password strength ${strength} of 4`}>
            <span className={strength > 0 ? `strength-${strength}` : ''} />
            <span className={strength > 1 ? `strength-${strength}` : ''} />
            <span className={strength > 2 ? `strength-${strength}` : ''} />
            <span className={strength > 3 ? `strength-${strength}` : ''} />
          </div>
          <p className="password-hint">Use 10 or more characters, with a mix of case, numbers and symbols.</p>

          <Input
            label="Confirm password"
            name="confirmPassword"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Enter your password again"
            minLength={10}
            maxLength={72}
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />

          {error && (
            <div className="auth-error" role="alert">
              <p style={{ margin: 0 }}>{error}</p>
              <button
                type="button"
                className="auth-link-btn"
                style={{ marginTop: '6px' }}
                onClick={resetToEmailStep}
              >
                Use a different email
              </button>
            </div>
          )}

          <div className="auth-step-actions">
            <button type="button" className="auth-link-btn" disabled={submitting} onClick={resetToEmailStep}>
              Use a different email
            </button>
          </div>

          <Button className="auth-submit" type="submit" size="large" disabled={submitting} aria-busy={submitting}>
            {submitting ? <><span className="button-spinner" /> Creating account…</> : 'Complete registration'}
          </Button>
          <p className="auth-terms">
            By joining, you agree to participate respectfully in the college community.
          </p>
        </form>
      )}

      <p className="auth-switch">
        {isLogin ? 'New to the network?' : 'Already a member?'}{' '}
        <Link to={isLogin ? '/join' : '/login'}>{isLogin ? 'Create an account' : 'Log in'}</Link>
      </p>
    </AuthFrame>
  )
}

function AuthPage({ mode }) {
  return <AuthPageInner key={mode} mode={mode} />
}

export default AuthPage
