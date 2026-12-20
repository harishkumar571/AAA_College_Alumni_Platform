import { Toaster } from 'react-hot-toast'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import AdminLayout from './components/AdminLayout.jsx'
import { AdminAuthProvider, useAdminAuth } from './context/AdminAuthContext.jsx'
import { ThemeProvider } from './context/ThemeContext.jsx'
import AdminLoginPage from './pages/AdminLoginPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import EmailAccessPage from './pages/EmailAccessPage.jsx'
import MembersPage from './pages/MembersPage.jsx'
import PlannedModulePage from './pages/PlannedModulePage.jsx'
import SettingsPage from './pages/SettingsPage.jsx'

function RequireAdmin({ children }) {
  const { isAuthenticated, isLoading } = useAdminAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }} aria-label="Verifying session">
        <span className="admin-spinner" style={{ width: 28, height: 28, color: 'var(--crimson)' }} />
      </main>
    )
  }

  return isAuthenticated ? children : <Navigate to="/login" replace state={{ from: location }} />
}

export default function App() {
  return (
    <ThemeProvider>
      <AdminAuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<AdminLoginPage />} />
            <Route
              element={
                <RequireAdmin>
                  <AdminLayout />
                </RequireAdmin>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="email-access" element={<EmailAccessPage />} />
              <Route path="students" element={<MembersPage role="STUDENT" />} />
              <Route path="alumni" element={<MembersPage role="ALUMNI" />} />
              <Route
                path="posts"
                element={
                  <PlannedModulePage
                    title="Community Posts"
                    description="Oversee community posts and reported content across the platform."
                    metricKey="posts"
                    metricLabel="Active community posts in PostgreSQL"
                  />
                }
              />
              <Route
                path="jobs"
                element={
                  <PlannedModulePage
                    title="Jobs and Internships"
                    description="Review career and internship opportunities shared with students and alumni."
                    metricKey="jobs"
                    metricLabel="Total job and internship listings in PostgreSQL"
                  />
                }
              />
              <Route
                path="events"
                element={
                  <PlannedModulePage
                    title="Events"
                    description="Track campus reunions, workshops, and alumni networking events."
                    metricKey="events"
                    metricLabel="Total event records in PostgreSQL"
                  />
                }
              />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
          <Toaster position="top-right" toastOptions={{ duration: 3600 }} />
        </BrowserRouter>
      </AdminAuthProvider>
    </ThemeProvider>
  )
}
