import { ArrowDown, ArrowRight, ArrowUpRight, BriefcaseBusiness, Check, ChevronDown, Compass, GraduationCap, HeartHandshake, MessageCircle, Network, ShieldCheck, Sparkles, UsersRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../services/api.js'
import useReveal from '../hooks/useReveal.js'

const faqs = [
  ['Who can join the Northstar alumni network?', 'Current students, verified graduates and college staff can take part. Alumni profiles are reviewed to keep the community trusted.'],
  ['Is membership limited to our college community?', 'Yes. The network is designed for our college community and its verified members.'],
  ['Can students share posts?', 'Students can read and interact with community posts. Publishing access is granted by staff after a request is reviewed.'],
  ['How do I find a mentor or career opportunity?', 'Members can explore alumni and opportunities from the directory and career areas once their account is active.'],
]

function SectionHeading({ eyebrow, title, children }) {
  return <div className="section-heading reveal"><p className="section-heading__eyebrow">{eyebrow}</p><h2>{title}</h2>{children && <p>{children}</p>}</div>
}

function LandingPage() {
  const rootRef = useReveal()
  const [stats, setStats] = useState(null)
  const [openFaq, setOpenFaq] = useState(0)

  useEffect(() => {
    let active = true
    api.get('/public/stats').then(({ data }) => { if (active) setStats(data.data ?? data) }).catch(() => { if (active) setStats({ unavailable: true }) })
    return () => { active = false }
  }, [])

  const statItems = [
    [stats?.alumni, 'Alumni in the network'], [stats?.opportunities, 'Career opportunities'], [stats?.upcomingEvents, 'Upcoming events'],
  ]

  return (
    <main className="landing page-enter" ref={rootRef}>
      <section className="hero-section" id="top">
        <div className="container hero-grid">
          <div className="hero-copy">
            <div className="hero-kicker"><span className="hero-kicker__dot" /> One college. A lifetime of connection.</div>
            <h1>Good things happen when <span>our paths cross.</span></h1>
            <p className="hero-description">Meet the people who share your roots. Find a mentor, pass an opportunity forward and stay part of the community that helped shape you.</p>
            <div className="hero-actions"><Link className="button button--primary button--large" to="/join">Join your community <ArrowRight size={17} /></Link><a className="button button--secondary button--large" href="#community">Explore the network <ArrowDown size={16} /></a></div>
            <div className="hero-proof"><div className="proof-avatars" aria-hidden="true"><span>AM</span><span>SK</span><span>JR</span><span>+</span></div><p><strong>A community that stays with you.</strong><br />Built around shared beginnings and what comes next.</p></div>
          </div>
          <div className="hero-art" aria-label="Illustration of a campus building and connected alumni" role="img">
            <div className="hero-art__note hero-art__note--top"><span className="note-icon"><Network size={17} /></span><span><strong>Meaningful connections</strong><small>Across every graduating class</small></span></div>
            <div className="campus-scene">
              <div className="scene-sun" />
              <div className="scene-cloud scene-cloud--one" /><div className="scene-cloud scene-cloud--two" />
              <div className="scene-tree scene-tree--left"><i /><b /></div><div className="scene-tree scene-tree--right"><i /><b /></div>
              <div className="campus-building"><div className="building-roof" /><div className="building-main"><div className="building-columns"><i /><i /><i /><i /></div><div className="building-door" /></div><div className="building-wing" /></div>
              <div className="scene-path" />
              <span className="scene-person scene-person--one" /><span className="scene-person scene-person--two" /><span className="scene-person scene-person--three" />
            </div>
            <div className="hero-art__note hero-art__note--bottom"><span className="note-icon note-icon--gold"><HeartHandshake size={17} /></span><span><strong>Give back. Move forward.</strong><small>Guidance, ideas and opportunity</small></span><ArrowUpRight className="note-arrow" size={17} /></div>
            <div className="hero-art__stamp"><GraduationCap size={19} /><span>Rooted here.<br /><strong>Ready for anywhere.</strong></span></div>
          </div>
        </div>
        <a className="hero-scroll" href="#community"><span /> Scroll to explore</a>
      </section>

      <section className="stats-band" id="community">
        <div className="container stats-grid">
          {statItems.map(([value, label], index) => <div className="stat-item reveal" key={label}><span className="stat-index">0{index + 1}</span><strong>{Number.isFinite(value) ? value.toLocaleString() : '—'}</strong><span>{label}</span></div>)}
          <p className="stats-note">{stats?.unavailable ? 'Community totals will appear as platform activity grows.' : 'Growing through the people who make our community.'}</p>
        </div>
      </section>

      <section className="section" id="why-northstar">
        <div className="container"><SectionHeading eyebrow="More than a directory" title="A community with room to grow.">The strongest networks are built on trust, shared experience and the willingness to show up for one another.</SectionHeading>
          <div className="feature-grid">
            <article className="feature-card reveal"><span className="feature-icon"><Compass size={21} /></span><span className="feature-number">01 / FIND YOUR PEOPLE</span><h3>Stay connected to your roots</h3><p>Reconnect with classmates and discover alumni across industries, cities and graduating years.</p><Link className="text-link" to="/alumni">Explore the directory <ArrowRight size={15} /></Link></article>
            <article className="feature-card reveal"><span className="feature-icon feature-icon--gold"><HeartHandshake size={21} /></span><span className="feature-number">02 / SHARE WHAT YOU KNOW</span><h3>Make the next step easier</h3><p>Find guidance from people who have walked a similar path, or offer perspective to someone just starting.</p><a className="text-link" href="#how-it-works">How it works <ArrowRight size={15} /></a></article>
            <article className="feature-card reveal"><span className="feature-icon feature-icon--green"><BriefcaseBusiness size={21} /></span><span className="feature-number">03 / OPEN NEW DOORS</span><h3>Bring opportunity closer</h3><p>Discover roles, internships, events and ideas shared by people invested in our community.</p><Link className="text-link" to="/jobs">View opportunities <ArrowRight size={15} /></Link></article>
          </div>
        </div>
      </section>

      <section className="section section--soft">
        <div className="container community-split">
          <div className="community-visual reveal"><div className="orbit orbit--outer" /><div className="orbit orbit--inner" /><div className="community-core"><GraduationCap size={28} /><span>ONE COMMUNITY</span></div><div className="orbit-person orbit-person--a"><UsersRound size={19} /></div><div className="orbit-person orbit-person--b"><MessageCircle size={18} /></div><div className="orbit-person orbit-person--c"><BriefcaseBusiness size={18} /></div><div className="orbit-person orbit-person--d"><Sparkles size={18} /></div><p className="visual-caption">Different journeys.<br /><strong>Shared beginnings.</strong></p></div>
          <div className="community-copy reveal"><p className="section-heading__eyebrow">A network for every chapter</p><h2>From your first semester to your next big idea.</h2><p>Whether you are finding your footing, building a career or looking for a way to give back, your college community can be part of what comes next.</p><ul className="benefit-list"><li><Check size={17} /> Students discover real-world perspectives and opportunities</li><li><Check size={17} /> Alumni reconnect and share experience on their terms</li><li><Check size={17} /> Staff help keep the community trusted and welcoming</li></ul><Link className="button button--outline" to="/join">Find your place here <ArrowRight size={16} /></Link></div>
        </div>
      </section>

      <section className="section" id="how-it-works"><div className="container"><SectionHeading eyebrow="Getting started" title="A few steps closer to your community." /><div className="steps-grid"><article className="step-card reveal"><span>01</span><div><h3>Create your account</h3><p>Join as a student or alum and tell the community a little about yourself.</p></div></article><article className="step-card reveal"><span>02</span><div><h3>Find people and ideas</h3><p>Explore profiles, conversations, events and opportunities from your college network.</p></div></article><article className="step-card reveal"><span>03</span><div><h3>Make connection count</h3><p>Reach out, share what you know and keep the network moving forward.</p></div></article></div></div></section>

      <section className="section section--soft" id="stories"><div className="container"><SectionHeading eyebrow="The alumni experience" title="A network is made by the people in it.">Sample reflections shown while the community gathers its own stories.</SectionHeading><div className="quote-grid"><figure className="quote-card reveal"><span className="quote-mark">“</span><blockquote>My first conversation here reminded me that I never have to figure out the next step alone.</blockquote><figcaption><span className="quote-avatar">AM</span><span><strong>Sample member</strong><small>Alumni community</small></span><span className="sample-label">Sample</span></figcaption></figure><figure className="quote-card reveal"><span className="quote-mark">“</span><blockquote>The best part of graduating is realizing the community keeps growing with you.</blockquote><figcaption><span className="quote-avatar quote-avatar--gold">SK</span><span><strong>Sample member</strong><small>Recent graduate</small></span><span className="sample-label">Sample</span></figcaption></figure></div></div></section>

      <section className="section faq-section"><div className="container faq-layout"><div className="faq-intro reveal"><p className="section-heading__eyebrow">Good to know</p><h2>Questions before you join?</h2><p>Here are a few details about how the network works.</p><Link className="text-link" to="/about">Learn about our community <ArrowRight size={15} /></Link></div><div className="faq-list">{faqs.map(([question, answer], index) => <article className={`faq-item reveal${openFaq === index ? ' faq-item--open' : ''}`} key={question}><h3><button aria-expanded={openFaq === index} onClick={() => setOpenFaq(openFaq === index ? -1 : index)}>{question}<ChevronDown size={19} /></button></h3>{openFaq === index && <p>{answer}</p>}</article>)}</div></div></section>

      <section className="final-cta"><div className="container final-cta__inner reveal"><div><p className="section-heading__eyebrow">Your people are here</p><h2>Keep the connection going.</h2><p>Join the college community and see where a familiar beginning can take you.</p></div><Link className="button button--light button--large" to="/join">Join the network <ArrowRight size={17} /></Link></div></section>

      <footer className="site-footer"><div className="container footer-main"><div className="footer-brand"><Link className="brand brand--footer" to="/"><span className="brand__mark"><GraduationCap size={21} /></span><span className="brand__name">Northstar <span>Alumni</span></span></Link><p>People, perspective and opportunity—connected by where we began.</p></div><div className="footer-column"><h3>Explore</h3><Link to="/about">About the network</Link><Link to="/alumni">Alumni directory</Link><Link to="/events">Events</Link><Link to="/jobs">Opportunities</Link></div><div className="footer-column"><h3>Your account</h3><Link to="/login">Log in</Link><Link to="/join">Join the network</Link><a href="mailto:alumni@college.edu">Contact the team</a></div><div className="footer-trust"><span><ShieldCheck size={18} /> A community built on trust</span><p>For students, alumni and staff of our college.</p></div></div><div className="container footer-bottom"><span>© {new Date().getFullYear()} Northstar Alumni Network</span><span>Made for the community that made us.</span></div></footer>

      <a className="back-to-top" href="#top" aria-label="Back to top"><ArrowDown size={18} /></a>
    </main>
  )
}

export default LandingPage
