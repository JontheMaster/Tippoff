import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { AuthProvider } from './lib/auth'
import { Admin } from './pages/Admin'
import { Candidates } from './pages/Candidates'
import { Leaderboard } from './pages/Leaderboard'
import { Login } from './pages/Login'
import { MyBets } from './pages/MyBets'
import { Profile } from './pages/Profile'
import { Weekend } from './pages/Weekend'
import { Welcome } from './pages/Welcome'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<Weekend />} />
            <Route path="wetten" element={<MyBets />} />
            <Route path="rangliste" element={<Leaderboard />} />
            <Route path="profil" element={<Profile />} />
            <Route path="spiele" element={<Candidates />} />
            <Route path="login" element={<Login />} />
            <Route path="admin" element={<Admin />} />
            <Route path="willkommen" element={<Welcome />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
