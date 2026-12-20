import { brandName } from '../brand.js'
import { Component } from 'react'

class ErrorBoundary extends Component {
  state = { hasError: false, errorMessage: '', errorStack: '' }

  static getDerivedStateFromError(error) {
    return { hasError: true, errorMessage: error?.message || 'Unknown render error', errorStack: error?.stack || '' }
  }

  componentDidCatch(error, errorInfo) {
    console.error('Application render failed', error, errorInfo.componentStack)
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="error-screen" role="alert">
          <span className="error-screen__mark">N</span>
          <p className="section-heading__eyebrow">{brandName}</p>
          <h1>We hit an unexpected problem.</h1>
          <p>Your account and community data are safe. Reload the page to try again.</p>
          {import.meta.env.DEV && <pre className="error-screen__detail">{this.state.errorStack}</pre>}
          <button className="button button--primary" type="button" onClick={() => window.location.reload()}>Reload page</button>
          <a href="/">Return to the home page</a>
        </main>
      )
    }
    return this.props.children
  }
}

export default ErrorBoundary
