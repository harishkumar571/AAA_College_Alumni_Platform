function Button({
  as: Component = 'button',
  variant = 'primary',
  size = 'medium',
  className = '',
  type = 'button',
  children,
  ...props
}) {
  return (
    <Component
      className={`button button--${variant} button--${size} ${className}`.trim()}
      {...(Component === 'button' ? { type } : {})}
      {...props}
    >
      {children}
    </Component>
  )
}

export default Button
