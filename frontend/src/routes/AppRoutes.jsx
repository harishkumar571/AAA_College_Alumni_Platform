import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import AboutPage from '../pages/AboutPage.jsx'
import AuthPage from '../pages/AuthPage.jsx'
import DashboardPage from '../pages/DashboardPage.jsx'
import ForgotPasswordPage from '../pages/ForgotPasswordPage.jsx'
import ProfilePage from '../pages/ProfilePage.jsx'
import SavedPostsPage from '../pages/SavedPostsPage.jsx'
import MessagesPage from '../pages/MessagesPage.jsx'
import MentorshipPage from '../pages/MentorshipPage.jsx'
import AdminPage from '../pages/AdminPage.jsx'
import NotificationsPage from '../pages/NotificationsPage.jsx'
import HomePage from '../pages/HomePage.jsx'
import MainLayout from '../layouts/MainLayout.jsx'
import DirectoryPage from '../pages/DirectoryPage.jsx'
import { useAuth } from '../hooks/useAuth.js'

function ProtectedRoute() {
  const { isAuthenticated, isLoading } = useAuth()
  const location = useLocation()
  if (isLoading) return <main className="route-loading" aria-label="Loading your account"><span className="button-spinner" /></main>
  return isAuthenticated ? <DashboardPage /> : <Navigate to="/login" replace state={{ from: location }} />
}

function RequireAuth({ children }) {
  const { isAuthenticated, isLoading } = useAuth()
  const location = useLocation()
  if (isLoading) return <main className="route-loading" aria-label="Loading your account"><span className="button-spinner" /></main>
  return isAuthenticated ? children : <Navigate to="/login" replace state={{ from: location }} />
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        <Route index element={<HomePage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="alumni" element={<DirectoryPage kind="alumni" />} />
        <Route path="events" element={<DirectoryPage kind="events" />} />
        <Route path="jobs" element={<DirectoryPage kind="jobs" />} />
        <Route path="login" element={<AuthPage mode="login" />} />
        <Route path="join" element={<AuthPage mode="register" />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="dashboard" element={<ProtectedRoute />} />
        <Route path="profile/:userId" element={<RequireAuth><ProfilePage /></RequireAuth>} />
        <Route path="saved" element={<RequireAuth><SavedPostsPage /></RequireAuth>} />
        <Route path="messages" element={<RequireAuth><MessagesPage /></RequireAuth>} />
        <Route path="mentorship" element={<RequireAuth><MentorshipPage /></RequireAuth>} />
        <Route path="admin" element={<RequireAuth><AdminPage /></RequireAuth>} />
        <Route path="notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />
        <Route path="*" element={<HomePage />} />
      </Route>
    </Routes>
  )
}

export default AppRoutes
