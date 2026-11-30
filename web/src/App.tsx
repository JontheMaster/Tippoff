import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { Candidates } from './pages/Candidates'
import { Leaderboard } from './pages/Leaderboard'
import { MyBets } from './pages/MyBets'
import { Profile } from './pages/Profile'
import { Weekend } from './pages/Weekend'

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Weekend />} />
          <Route path="wetten" element={<MyBets />} />
          <Route path="rangliste" element={<Leaderboard />} />
          <Route path="profil" element={<Profile />} />
          <Route path="spiele" element={<Candidates />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
