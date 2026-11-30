import { NavLink, Outlet } from 'react-router-dom'
import { coins } from '../lib/format'
import { demoBalance } from '../data/demo'
import { Icon, Orb, type IconName } from './Icon'

const tabs: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Wochenende', icon: 'ball' },
  { to: '/wetten', label: 'Tipps', icon: 'ticket' },
  { to: '/rangliste', label: 'Rangliste', icon: 'trophy' },
  { to: '/profil', label: 'Profil', icon: 'user' },
]

export function AppShell() {
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Orb />
          <div>
            Wettbüro
            <small>Post SV Nürnberg</small>
          </div>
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
