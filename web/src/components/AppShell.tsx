import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth-context'
import { coins } from '../lib/format'
import { Icon, Logo, type IconName } from './Icon'
import { InstallBanner } from './InstallSheet'

const tabs: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Wochenende', icon: 'ball' },
  { to: '/wetten', label: 'Tipps', icon: 'ticket' },
  { to: '/rangliste', label: 'Rangliste', icon: 'trophy' },
  { to: '/profil', label: 'Profil', icon: 'user' },
]

export function AppShell() {
  const { session, profile, balance, loading } = useAuth()
  const [scrolled, setScrolled] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Angemeldet, aber noch ohne Profil: zuerst Einladungscode und Spitzname
  useEffect(() => {
    if (!loading && session && !profile && !['/willkommen', '/login'].includes(location.pathname)) {
      navigate('/willkommen', { replace: true })
    }
  }, [loading, session, profile, location.pathname, navigate])

  return (
    <div className="app">
      <header className="topbar" data-scrolled={scrolled}>
        <Link to="/" className="brand">
          <Logo />
          <span>Tippoff</span>
        </Link>
        {profile && balance != null ? (
          <Link to="/wetten" className="coins" aria-label={`Guthaben: ${coins(balance)} Coins`}>
            <span className="coin">
              <Icon name="coin" />
            </span>
            <span className="num">{coins(balance)}</span>
          </Link>
        ) : (
          !loading &&
          !session && (
            <Link to="/login" className="coins coins--login">
              <Icon name="login" />
              Anmelden
            </Link>
          )
        )}
      </header>

      <main>
        {!['/login', '/willkommen'].includes(location.pathname) && <InstallBanner />}
        <Outlet />
      </main>

      <nav className="tabbar" aria-label="Hauptnavigation">
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'} className="tab">
            <Icon name={t.icon} />
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
