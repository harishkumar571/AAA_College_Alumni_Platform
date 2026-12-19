import { Outlet } from 'react-router-dom'
import PrimaryNavigation from '../components/navigation/PrimaryNavigation.jsx'

function MainLayout() {
  return (
    <div className="min-h-screen">
      <PrimaryNavigation />
      <Outlet />
    </div>
  )
}

export default MainLayout
