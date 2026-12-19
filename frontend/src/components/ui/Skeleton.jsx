function Skeleton({ className = '', ...props }) {
  return <span className={`skeleton ${className}`.trim()} aria-hidden="true" {...props} />
}

export default Skeleton
