import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import PrimaryNavigation from '../components/navigation/PrimaryNavigation.jsx'

function MainLayout() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [pathname])

  return (
    <div className="min-h-screen app-shell-root">
      <PrimaryNavigation />
      <Outlet />
    </div>
  )
}

export default MainLayout
