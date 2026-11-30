import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { coins } from '../lib/format'
import { demoBalance } from '../data/demo'
import { Icon, Logo, type IconName } from './Icon'

const tabs: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Wochenende', icon: 'ball' },
  { to: '/wetten', label: 'Tipps', icon: 'ticket' },
  { to: '/rangliste', label: 'Rangliste', icon: 'trophy' },
  { to: '/profil', label: 'Profil', icon: 'user' },
]

export function AppShell() {
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <div className="app">
      <header className="topbar" data-scrolled={scrolled}>
        <div className="brand">
          <Logo />
          <span>Tippoff</span>
        </div>
        <div className="coins" aria-label={`Guthaben: ${coins(demoBalance)} Coins`}>
          <span className="coin">
            <Icon name="coin" />
          </span>
          <span className="num">{coins(demoBalance)}</span>
        </div>
      </header>

      <main>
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
