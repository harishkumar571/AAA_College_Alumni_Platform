import { ArrowLeft, Check, Eye, EyeOff, GraduationCap, LockKeyhole, ShieldCheck, UsersRound } from 'lucide-react'
import { useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import Button from '../components/ui/Button.jsx'
import Input from '../components/ui/Input.jsx'
import { useAuth } from '../hooks/useAuth.js'

function AuthFrame({ children, mode }) {
  return <main className="auth-page page-enter"><div className="auth-frame"><aside className="auth-aside"><Link className="brand brand--auth" to="/"><span className="brand__mark"><GraduationCap size={21} /></span><span className="brand__name">Northstar <span>Alumni</span></span></Link><div className="auth-aside__copy"><span className="auth-aside__eyebrow">A familiar place to begin again</span><h1>{mode === 'login' ? 'Your community is just a sign-in away.' : 'The connection keeps growing.'}</h1><p>Find the people, guidance and opportunities that bring your college community closer.</p><div className="auth-aside__benefit"><span><UsersRound size={18} /></span><p><strong>Stay connected</strong><small>Across classes, careers and chapters</small></p></div><div className="auth-aside__benefit"><span><ShieldCheck size={18} /></span><p><strong>A trusted network</strong><small>For students, alumni and college staff</small></p></div></div><div className="auth-aside__footer">Rooted here. Ready for anywhere.</div></aside><section className="auth-panel"><Link className="auth-back" to="/"><ArrowLeft size={15} /> Back to home</Link>{children}</section></div></main>
}

function AuthPage({ mode }) {
  const { user, login, register } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [role, setRole] = useState('STUDENT')
  const isLogin = mode === 'login'
  const [password, setPassword] = useState('')
  const strength = useMemo(() => [password.length >= 10, /[A-Z]/.test(password) && /[a-z]/.test(password), /\d/.test(password), /[^A-Za-z0-9]/.test(password)].filter(Boolean).length, [password])

  if (user) return <Navigate to="/dashboard" replace />

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    const formData = new FormData(event.currentTarget)
    const payload = Object.fromEntries(formData.entries())
    try {
      if (isLogin) await login({ email: payload.email, password: payload.password })
      else {
        if (payload.password !== payload.confirmPassword) throw new Error('Passwords do not match')
        await register({ name: payload.name, email: payload.email, password: payload.password, role })
      }
      toast.success(isLogin ? 'Welcome back.' : role === 'ALUMNI' ? 'Account created. Alumni verification is pending.' : 'Your account is ready.')
      navigate(location.state?.from?.pathname || '/dashboard', { replace: true })
    } catch (submitError) {
      const message = submitError.message === 'Passwords do not match' ? submitError.message : submitError.response?.data?.error || 'We could not complete that request. Please try again.'
      setError(message)
    } finally {
      setSubmitting(false)
    }
  }

  return <AuthFrame mode={mode}><div className="auth-heading"><span className="auth-heading__icon"><LockKeyhole size={19} /></span><p className="section-heading__eyebrow">{isLogin ? 'Welcome back' : 'Become a member'}</p><h2>{isLogin ? 'Log in to your network' : 'Create your account'}</h2><p>{isLogin ? 'Pick up where your community left off.' : 'Join the people connected by where we began.'}</p></div>
    <form className="auth-form" onSubmit={handleSubmit}>
      {!isLogin && <><div className="auth-role-select" role="group" aria-label="Choose your membership type"><button className={role === 'STUDENT' ? 'auth-role auth-role--selected' : 'auth-role'} type="button" onClick={() => setRole('STUDENT')}><GraduationCap size={17} /><span><strong>Student</strong><small>Currently enrolled</small></span>{role === 'STUDENT' && <Check size={16} />}</button><button className={role === 'ALUMNI' ? 'auth-role auth-role--selected' : 'auth-role'} type="button" onClick={() => setRole('ALUMNI')}><UsersRound size={17} /><span><strong>Alumni</strong><small>Graduate verification</small></span>{role === 'ALUMNI' && <Check size={16} />}</button></div><Input label="Full name" name="name" autoComplete="name" placeholder="Your name" minLength={2} maxLength={100} required /></>}
      <Input label="College email" name="email" type="email" autoComplete="email" placeholder="you@example.edu" maxLength={254} required />
      <div className="password-field"><Input label="Password" name="password" type={showPassword ? 'text' : 'password'} autoComplete={isLogin ? 'current-password' : 'new-password'} placeholder={isLogin ? 'Enter your password' : 'At least 10 characters'} minLength={10} maxLength={72} required value={password} onChange={(event) => setPassword(event.target.value)} /><button type="button" className="password-toggle" onClick={() => setShowPassword((shown) => !shown)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
      {!isLogin && <><div className="password-strength" aria-label={`Password strength ${strength} of 4`}><span className={strength > 0 ? `strength-${strength}` : ''} /><span className={strength > 1 ? `strength-${strength}` : ''} /><span className={strength > 2 ? `strength-${strength}` : ''} /><span className={strength > 3 ? `strength-${strength}` : ''} /></div><p className="password-hint">Use 10 or more characters, with a mix of case, numbers and symbols.</p><Input label="Confirm password" name="confirmPassword" type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="Enter your password again" minLength={10} maxLength={72} required /></>}
      {isLogin && <div className="auth-forgot"><Link to="/forgot-password">Forgot password?</Link></div>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <Button className="auth-submit" type="submit" size="large" disabled={submitting}>{submitting ? <><span className="button-spinner" /> Please wait…</> : isLogin ? 'Log in' : 'Create account'}</Button>
      {!isLogin && <p className="auth-terms">By joining, you agree to participate respectfully in the college community. Alumni accounts stay pending until verified by college staff.</p>}
    </form>
    <p className="auth-switch">{isLogin ? 'New to the network?' : 'Already a member?'} <Link to={isLogin ? '/join' : '/login'}>{isLogin ? 'Create an account' : 'Log in'}</Link></p>
  </AuthFrame>
}

export default AuthPage
