function Avatar({ name = '', src, size = 'medium', className = '' }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'A'
  return (
    <span className={`avatar avatar--${size} ${className}`.trim()} role="img" aria-label={name || 'Profile'}>
      {src ? <img src={src} alt="" loading="lazy" /> : <span aria-hidden="true">{initials}</span>}
    </span>
  )
}

export default Avatar
