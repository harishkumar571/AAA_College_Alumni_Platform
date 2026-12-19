import { ArrowLeft, MailCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import Card from '../components/ui/Card.jsx'

function ForgotPasswordPage() {
  return <main className="forgot-page container page-enter"><Card><span className="auth-heading__icon"><MailCheck size={20} /></span><p className="section-heading__eyebrow">Account recovery</p><h1>Password reset</h1><p>Secure reset delivery is not configured for this project yet. Contact the college platform team to restore access; no reset link will be generated or displayed in the browser.</p><a className="button button--primary" href="mailto:alumni@college.edu">Contact the platform team</a><Link className="forgot-back" to="/login"><ArrowLeft size={15} /> Return to log in</Link></Card></main>
}

export default ForgotPasswordPage
