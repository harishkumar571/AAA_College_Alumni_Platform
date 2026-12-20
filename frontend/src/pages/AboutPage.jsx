import { brandName } from '../brand.js'
import { HeartHandshake, ShieldCheck, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'

function AboutPage() {
  return <main className="directory-page container page-enter"><div className="directory-hero"><p className="section-heading__eyebrow">About {brandName}</p><h1>Our college connection doesn’t end at graduation.</h1><p>The platform brings students, alumni and staff together around the relationships and shared experience that make a college community last.</p></div><div className="feature-grid about-grid"><article className="feature-card"><span className="feature-icon"><UsersRound size={21} /></span><h3>Belong to a wider community</h3><p>Meet people whose stories began in the same halls, across graduating years and professional paths.</p></article><article className="feature-card"><span className="feature-icon feature-icon--gold"><HeartHandshake size={21} /></span><h3>Share perspective freely</h3><p>Make it easier to ask for advice, offer a useful introduction or support someone starting out.</p></article><article className="feature-card"><span className="feature-icon feature-icon--green"><ShieldCheck size={21} /></span><h3>Keep the network trusted</h3><p>Membership is intended for our college community, with staff oversight to maintain a respectful space.</p></article></div><p className="about-cta"><Link className="button button--primary" to="/join">Become part of it <span aria-hidden="true">→</span></Link></p></main>
}

export default AboutPage
