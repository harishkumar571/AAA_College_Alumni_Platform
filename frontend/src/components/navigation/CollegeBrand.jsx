import { Link } from 'react-router-dom'
import { brandName } from '../../brand.js'

export default function CollegeBrand({ onClick }) {
  return (
    <Link className="college-brand" to="/" onClick={onClick} aria-label={`${brandName} home`}>
      <img src="/images/college-logo.png" alt="" width="50" height="50" />
      <span>AAA College <small>Alumni Platform</small></span>
    </Link>
  )
}
