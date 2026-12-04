import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from '@shared/auth/AuthContext'
import ServerStatus from '@shared/components/ServerStatus'
import { NotificationsProvider } from '@shared/notifications/NotificationsContext'

// App-wide providers: the router, the "can't reach the server" screen, the logged-in user and their
// notifications (polled for every logged-in role, see NotificationsContext.jsx).
// (The cart provider is customer-only, so it lives in roles/customer/routes.jsx.)
export default function Providers({ children }) {
  return (
    <BrowserRouter>
      <ServerStatus>
        <AuthProvider>
          <NotificationsProvider>{children}</NotificationsProvider>
        </AuthProvider>
      </ServerStatus>
    </BrowserRouter>
  )
}
