'use client'

// Frame of the admin and doctor panels (laid out after the Fernly dashboard reference): sidebar with a
// sliding rail and a status card, search header, quick-access dock, database search (Ctrl K) and the
// patient record drawer.
import { UserButton } from '@clerk/nextjs'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import {
  Activity, AudioLines, BarChart3, Bell, HeartPulse, LayoutDashboard, MessageSquare, Power, ScrollText, Search, Settings, ShieldCheck, Siren, Users, X,
} from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import toast from 'react-hot-toast'
import { ALERT } from '@/components/alert-meta'
import { URGENT } from '@/components/emergency'
import { EcgLoader } from '@/components/ui/ecg-loader'
import { Avatar, Badge, EASE, PageHead } from '@/components/ui/glass'
import GlassDock, { type DockItem } from '@/components/ui/glass-dock'
import LiquidButton from '@/components/ui/liquid-button'
import PerspectiveGrid from '@/components/ui/perspective-grid'
import SearchModal from '@/components/ui/search-modal'
import MobileNav from '@/components/mobile-nav'
import GuardianAI, { AssistantButton, openAssistant } from '@/components/ai/launcher'
import { cn } from '@/lib/cn'
import { actions, supabase, useAlerts, useMe, usePatients, useRequests, type Patient } from '@/lib/data'
import { canOpen, homeFor } from '@/lib/roles'
import { focusIds } from '@/lib/vitals'
import type { DrawerTab } from './patient-drawer'
import PanelSwitch from '@/components/panel-switch'
import ProfilePhoto from '@/components/profile-photo'
import SetupScreen from '@/components/setup-help'

type Area = 'admin' | 'doctor'
interface Staff {
  me: Patient
  base: '/dashboard' | '/doctor'
  openPatient: (id: string, tab?: DrawerTab) => void
  /** open the database search; with `pick`, choosing a person calls it instead of opening the record */
  openSearch: (pick?: (id: string) => void) => void
}
// the patient record is loaded apart from the panel, then kept ready
const loadDrawer = () => import('./patient-drawer')
const PatientDrawer = dynamic(loadDrawer)

const StaffContext = createContext<Staff | null>(null)
export const useStaff = () => useContext(StaffContext)!

const NAV = {
  admin: [
    { group: 'Menu', path: '', label: 'Overview', icon: LayoutDashboard },
    { group: 'Menu', path: '/patients', label: 'Patients', icon: Users },
    { group: 'Menu', path: '/ecg', label: 'Heart monitor', icon: Activity },
    { group: 'Menu', path: '/alerts', label: 'Alerts', icon: Siren, count: 'alerts' },
    { group: 'Menu', path: '/support', label: 'Support', icon: MessageSquare, count: 'support' },
    { group: 'Manage', path: '/analytics', label: 'Analytics', icon: BarChart3 },
    { group: 'Manage', path: '/admin-requests', label: 'Access', icon: ShieldCheck, count: 'requests' },
    { group: 'Manage', path: '/audit-log', label: 'Activity log', icon: ScrollText },
    { group: 'Manage', path: '/settings', label: 'Settings', icon: Settings },
  ],
  doctor: [
    { group: 'Menu', path: '', label: 'Overview', icon: LayoutDashboard },
    { group: 'Menu', path: '/patients', label: 'My patients', icon: Users },
    { group: 'Menu', path: '/ecg', label: 'Heart monitor', icon: Activity },
    { group: 'Menu', path: '/alerts', label: 'Alerts', icon: Siren, count: 'alerts' },
    { group: 'Menu', path: '/support', label: 'Patient chat', icon: MessageSquare, count: 'support' },
    { group: 'Menu', path: '/analytics', label: 'Analytics', icon: BarChart3 },
  ],
} as const

export default function StaffShell({ area, children }: { area: Area; children: ReactNode }) {
  const { data: me, error } = useMe()
  const router = useRouter()
  // access can change while the panel is open
  const allowed = me ? canOpen(me.role, area) : true
  useEffect(() => { if (me && !allowed) router.replace(homeFor(me.role)) }, [me, allowed, router])

  if (error || me === null) return <SetupScreen error={error} />
  if (!me || !allowed) return <EcgLoader note="Checking your access" />
  return <MotionConfig reducedMotion="user"><Frame area={area} me={me}>{children}</Frame></MotionConfig>
}

/** The pages on the phone's bottom bar (the rest sit under "More"), with their short names. */
const PHONE_TABS: Record<string, string> = { '': 'Home', '/patients': 'Patients', '/ecg': 'Heart', '/alerts': 'Alerts' }

/** The line under each page title; the overview greets the person instead. */
const ABOUT: Record<string, string> = {
  '/patients': 'Everyone in your care, with their live readings.',
  '/ecg': 'Live rhythm and history for one patient at a time.',
  '/alerts': 'What was raised, and what has been handled.',
  '/support': 'Messages and help requests from patients.',
  '/analytics': 'Trends across alerts, responses and heart rates.',
  '/admin-requests': 'Who may open which panel.',
  '/audit-log': 'Who changed what, and when.',
  '/settings': 'Monitoring and notification preferences.',
}

type NavEntry = { group: string; href: string; label: string; icon: typeof Users; current: boolean; badge: number }

function Count({ n }: { n: number }) {
  return <motion.span key={n} initial={{ scale: 0.5 }} animate={{ scale: 1 }} className="ml-auto rounded-md bg-red px-1.5 py-0.5 font-mono text-[10.5px] leading-4 font-bold text-white">{n > 99 ? '99+' : n}</motion.span>
}

function Sidebar({ person, nav, onGo, onPrefetch, panel, switcher, children }: { person: string; nav: NavEntry[]; onGo: (href: string) => void; onPrefetch: (href: string) => void; panel: string; switcher: ReactNode; children: ReactNode }) {
  return (
    <motion.aside initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.7, ease: EASE }}
      className="sticky top-4 hidden h-[calc(100svh-2rem)] w-[232px] shrink-0 flex-col overflow-hidden rounded-[28px] bg-card pt-4 pb-3 shadow-[0_18px_40px_-26px_rgba(60,40,15,0.5)] lg:flex xl:w-[252px]">
      <button type="button" onClick={() => onGo(nav[0].href)} className="flex cursor-pointer items-center gap-3 px-6 text-left">
        <Image src="/logo/mark.png" alt="" width={42} height={42} className="rounded-full" priority />
        <span className="font-display text-[18px] leading-tight font-extrabold">Guardian <span className="text-green">Pulse</span>
          <span className="block font-sans text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">{panel}</span></span>
      </button>
      <div className="mx-3 mt-3 flex shrink-0 items-center gap-3 rounded-2xl bg-paper/60 p-2.5 [@media(max-height:860px)]:mt-2 [@media(max-height:860px)]:p-1.5">
        <ProfilePhoto size={44} />
        <span className="min-w-0"><b className="block truncate text-sm">{person}</b><span className="block text-[11px] text-muted">Tap photo to change</span></span>
      </div>
      <div className="mt-2 shrink-0 px-3 empty:hidden">{switcher}</div>
      <div className="mt-5 min-h-0 flex-1 overflow-y-auto overscroll-contain [@media(max-height:940px)]:mt-3">
        {[...new Set(nav.map((n) => n.group))].map((group) => (
          <nav key={group} aria-label={group} className="mb-4 [@media(max-height:940px)]:mb-1.5">
            <p className="px-7 pb-2 text-[11px] font-bold tracking-[0.12em] text-muted uppercase">{group}</p>
            <ul>
              {nav.filter((n) => n.group === group).map((n) => (
                <li key={n.href}>
                  <button type="button" aria-current={n.current ? 'page' : undefined} onClick={() => onGo(n.href)} onPointerEnter={() => onPrefetch(n.href)}
                    className={cn('group relative flex min-h-11 [@media(max-height:940px)]:min-h-9 w-full cursor-pointer items-center gap-3.5 pr-4 pl-7 text-left text-[15px] transition-colors', n.current ? 'font-bold text-ink' : 'font-medium text-muted hover:text-ink')}>
                    {n.current && <motion.span layoutId="nav-rail" className="absolute top-1.5 bottom-1.5 left-0 w-[5px] rounded-r-md bg-green" transition={{ type: 'spring', bounce: 0, duration: 0.45 }} />}
                    <n.icon className={cn('size-5 transition-transform group-hover:scale-110', n.current && 'text-green')} />
                    {n.label}
                    {!!n.badge && <Count n={n.badge} />}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="swirl mx-3 mt-2 shrink-0 rounded-[22px] p-4 [@media(max-height:860px)]:p-3 [@media(max-height:860px)]:[&>span:first-child]:hidden [@media(max-height:860px)]:[&>p:first-of-type]:mt-0 [@media(max-height:860px)]:[&>div[aria-hidden]]:hidden [@media(max-height:860px)]:[&>button]:mt-2">{children}</div>
    </motion.aside>
  )
}

function Frame({ area, me, children }: { area: Area; me: Patient; children: ReactNode }) {
  const base = area === 'admin' ? '/dashboard' : '/doctor'
  const router = useRouter()
  const pathname = usePathname()
  const { data: patients } = usePatients()
  const { data: alerts } = useAlerts()
  const { data: requests } = useRequests()
  const [drawer, setDrawer] = useState<{ id: string; tab: DrawerTab } | null>(null)
  const [search, setSearch] = useState<{ pick?: (id: string) => void } | null>(null)

  // badges count current users only (and any open SOS)
  const watched = focusIds(patients ?? [], alerts ?? [])
  const active = alerts?.filter((a) => a.status === 'active' && watched.has(a.patient_id)) ?? []
  const counts = {
    alerts: active.length,
    support: patients?.filter((p) => p.needs_support && watched.has(p.id)).length ?? 0,
    requests: area === 'admin' ? (requests?.filter((r) => r.status === 'pending').length ?? 0) : 0,
  }
  const openPatient = useCallback((id: string, tab: DrawerTab = 'live') => setDrawer({ id, tab }), [])
  const openSearch = useCallback((pick?: (id: string) => void) => setSearch({ pick }), [])
  const nav: NavEntry[] = NAV[area].map((n) => ({
    group: n.group, label: n.label, icon: n.icon, href: base + n.path,
    current: n.path ? pathname.startsWith(base + n.path) : pathname === base,
    badge: 'count' in n ? counts[n.count] : 0,
  }))
  const panel = area === 'admin' ? 'Administration' : 'Doctor panel'
  const here = nav.find((n) => n.current && n.href !== base)

  useNewAlertNotice(alerts, patients, openPatient)

  // the other pages and the patient record are fetched in the background, so opening them is immediate
  useEffect(() => { NAV[area].forEach((n) => router.prefetch(base + n.path)); loadDrawer() }, [area, base, router])

  useEffect(() => {
    const wake = () => { if (!document.hidden) fetch('/api/telemetry/tick', { method: 'POST' }).catch(() => null) }
    wake()
    const t = setInterval(wake, 20_000)
    return () => clearInterval(t)
  }, [])

  const monitored = patients?.filter((p) => p.monitor_enabled).length ?? 0
  const total = patients?.length ?? 0
  const anyOn = monitored > 0
  const toggleAll = () => {
    if (window.confirm(`Turn monitoring ${anyOn ? 'OFF' : 'ON'} for every patient?`)) actions.setAllMonitors(!anyOn)
  }
  const assistant: DockItem = { title: 'Guardian AI', icon: AudioLines, onClick: () => openAssistant() }
  const dock: DockItem[] = area === 'admin' ? [
    assistant,
    { title: 'Search', icon: Search, onClick: () => openSearch() },
    { title: 'Active alerts', icon: Siren, badge: counts.alerts, active: pathname === '/dashboard/alerts', onClick: () => router.push('/dashboard/alerts') },
    { title: 'Support inbox', icon: MessageSquare, badge: counts.support, active: pathname === '/dashboard/support', onClick: () => router.push('/dashboard/support') },
    { title: 'Heart monitor', icon: HeartPulse, active: pathname === '/dashboard/ecg', onClick: () => router.push('/dashboard/ecg') },
    { title: 'Approvals', icon: ShieldCheck, badge: counts.requests, active: pathname === '/dashboard/admin-requests', onClick: () => router.push('/dashboard/admin-requests') },
    { title: anyOn ? 'Turn all monitoring off' : 'Turn all monitoring on', icon: Power, active: anyOn, onClick: toggleAll },
  ] : [
    assistant,
    { title: 'Find my patient', icon: Search, onClick: () => openSearch() },
    { title: 'My patients', icon: Users, active: pathname === '/doctor/patients', onClick: () => router.push('/doctor/patients') },
    { title: 'Live rhythm', icon: HeartPulse, active: pathname === '/doctor/ecg', onClick: () => router.push('/doctor/ecg') },
    { title: 'Urgent alerts', icon: Siren, badge: counts.alerts, active: pathname === '/doctor/alerts', onClick: () => router.push('/doctor/alerts') },
    { title: 'Patient chat', icon: MessageSquare, badge: counts.support, active: pathname === '/doctor/support', onClick: () => router.push('/doctor/support') },
  ]

  return (
    <StaffContext.Provider value={{ me, base, openPatient, openSearch }}>
      <div className="relative min-h-screen pb-28">
        <div className="pointer-events-none fixed inset-0 -z-10"><PerspectiveGrid className="h-full" gridSize={34} /><div className="aurora absolute inset-0" /></div>

        <div className="mx-auto flex max-w-[1640px] items-start gap-4 px-3 pt-3 lg:px-4 lg:pt-4">
          <Sidebar person={me.name} nav={nav} panel={panel} onGo={(h) => router.push(h)} onPrefetch={(h) => router.prefetch(h)} switcher={<PanelSwitch role={me.role} current={area} />}>
            <span className="grid size-8 place-items-center rounded-full bg-card text-ink">{area === 'admin' ? <Power className="size-4" /> : <Siren className="size-4" />}</span>
            {area === 'admin' ? (<>
              <p className="mt-3 font-display text-[19px] leading-tight font-bold">Monitoring is {anyOn ? 'on' : 'off'}</p>
              <p className="mt-1 text-xs text-beige">{monitored} of {total} patients</p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-card/20" aria-hidden="true">
                <motion.div className="h-full rounded-full bg-mint" initial={{ width: 0 }} animate={{ width: `${total ? (monitored / total) * 100 : 0}%` }} transition={{ duration: 1, ease: EASE }} />
              </div>
              <LiquidButton size="sm" variant="beige" disabled={!total} className="mt-4 w-full" onClick={toggleAll}>{anyOn ? 'Turn all off' : 'Turn all on'}</LiquidButton>
            </>) : (<>
              <p className="mt-3 font-display text-[19px] leading-tight font-bold">{counts.alerts ? `${counts.alerts} alert${counts.alerts > 1 ? 's' : ''} waiting` : 'All patients clear'}</p>
              <p className="mt-1 text-xs text-beige">{counts.support} asking for support</p>
              <LiquidButton size="sm" variant="beige" className="mt-4 w-full" onClick={() => router.push('/doctor/alerts')}>Open alerts</LiquidButton>
            </>)}
          </Sidebar>

          <div className="min-w-0 flex-1">
            <header className="sticky top-3 z-20 flex items-center gap-2 rounded-[28px] border border-black/5 bg-card px-2.5 py-2.5 shadow-[0_18px_40px_-26px_rgba(60,40,15,0.5)] sm:gap-3 sm:px-4 max-lg:top-0 max-lg:-mx-3 max-lg:-mt-3 max-lg:rounded-t-none lg:top-4">
              <button type="button" onClick={() => router.push(base)} aria-label="Overview" className="shrink-0 cursor-pointer rounded-full lg:hidden">
                <Image src="/logo/mark.png" alt="" width={44} height={44} className="rounded-full" />
              </button>
              <button type="button" onClick={() => openSearch()} className="flex h-12 min-w-0 max-w-[440px] flex-1 cursor-pointer items-center gap-3 rounded-full bg-paper/60 px-4 text-left text-sm text-muted transition-shadow hover:shadow-[0_0_0_2px_rgba(23,97,60,0.35)]">
                <Search className="size-[18px] shrink-0" />
                <span className="min-w-0 flex-1 truncate">Search people and actions</span>
                <kbd className="hidden rounded-md bg-card px-2 py-0.5 font-mono text-[11px] font-bold sm:block">Ctrl K</kbd>
              </button>
              <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
                <span className="hidden xl:block"><Badge tone="green" live>Live</Badge></span>
                <AssistantButton className="!size-11" />
                <button type="button" aria-label={`${counts.alerts} active alerts`} onClick={() => router.push(`${base}/alerts`)} className="relative grid size-12 cursor-pointer place-items-center rounded-full bg-paper/60 transition-colors hover:bg-sand/70">
                  <Bell className="size-5" />{!!counts.alerts && <span className="absolute top-0 right-0 grid min-w-[18px] place-items-center rounded-full bg-red px-1 font-mono text-[10px] leading-[18px] font-bold text-white">{counts.alerts > 9 ? '9+' : counts.alerts}</span>}
                </button>
                <span className="flex size-10 shrink-0 items-center justify-center"><UserButton /></span>
                <span className="hidden min-w-0 md:block"><b className="block max-w-[180px] truncate text-sm leading-tight">{me.name}</b><span className="block max-w-[180px] truncate text-xs text-muted">{me.email}</span></span>
              </div>
            </header>
            <PanelSwitch role={me.role} current={area} className="mt-2 !bg-card shadow-sm lg:hidden" />

            {/* the new page starts at once; it does not wait for the old one to leave */}
              <motion.main key={pathname} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: EASE }} className="space-y-4 pt-5">
                {here && <PageHead title={here.label} sub={ABOUT[here.href.slice(base.length)]} />}
                {children}
              </motion.main>
          </div>
        </div>

        <GlassDock items={dock} className="hidden lg:block" />
        <MobileNav className="lg:hidden"
          tabs={nav.filter((n) => PHONE_TABS[n.href.slice(base.length)]).map((n) => ({ title: PHONE_TABS[n.href.slice(base.length)], icon: n.icon, active: n.current, badge: n.badge, onClick: () => router.push(n.href) }))}
          more={[
            ...nav.filter((n) => !PHONE_TABS[n.href.slice(base.length)]).map((n) => ({ title: n.label, icon: n.icon, active: n.current, badge: n.badge, onClick: () => router.push(n.href) })),
            area === 'admin' ? { title: anyOn ? 'Turn all off' : 'Turn all on', icon: Power, onClick: toggleAll } : { title: 'Find patient', icon: Search, onClick: () => openSearch() },
          ]} />
        <PeopleSearch area={area} open={!!search} onOpen={() => openSearch()} onClose={() => setSearch(null)}
          pick={(id) => { (search?.pick ?? openPatient)(id); setSearch(null) }}
          pages={nav.map((n) => ({ label: n.label, icon: <n.icon className="size-4" />, onClick: () => { router.push(n.href); setSearch(null) } }))} />
        <AnimatePresence>
          {drawer && <PatientDrawer key={drawer.id} id={drawer.id} tab={drawer.tab} onClose={() => setDrawer(null)} />}
        </AnimatePresence>
        <GuardianAI area={area} me={me} />
      </div>
    </StaffContext.Provider>
  )
}

type Found = { id: string; name: string; email: string | null; phone: string | null; avatar_url: string | null; role: string }

/** Command palette backed by the database; row access rules limit what can be found. */
function PeopleSearch({ area, open, onOpen, onClose, pick, pages }: {
  area: Area; open: boolean; onOpen: () => void; onClose: () => void; pick: (id: string) => void
  pages: { label: string; icon: ReactNode; onClick: () => void }[]
}) {
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Found[]>([])
  useEffect(() => { if (!open) setQuery('') }, [open])
  useEffect(() => {
    if (!open) return
    let alive = true
    const t = setTimeout(async () => {
      // characters that would change the filter syntax are dropped
      const q = query.replace(/[,()*%\\"]/g, ' ').trim()
      let req = supabase().from('profiles').select('id, name, email, phone, avatar_url, role').order('last_active', { ascending: false, nullsFirst: false }).limit(8)
      if (q) req = req.or(`name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`)
      const { data, error } = await req
      if (!alive) return
      if (error) toast.error(error.message)
      setFound((data ?? []) as Found[])
    }, query ? 180 : 0)
    return () => { alive = false; clearTimeout(t) }
  }, [query, open])

  return (
    <SearchModal key={String(open)} modal open={open} onOpenChange={(v) => (v ? onOpen() : onClose())} onQueryChange={setQuery}
      placeholder={area === 'admin' ? 'Search by name, email or phone' : 'Search your patients'}
      results={found.map((p) => ({
        name: p.name, meta: [p.email, p.phone, p.role !== 'patient' ? p.role : ''].filter(Boolean).join(' · '), avatar: p.avatar_url ?? undefined,
        href: p.id,
      }))}
      onSelectResult={(r) => { if (r.href) pick(r.href) }}
      quickActions={query ? [] : pages.slice(0, 5)} />
  )
}

/** Announces alerts that arrive while the panel is open (and as desktop notices if enabled in Settings). */
function useNewAlertNotice(alerts: ReturnType<typeof useAlerts>['data'], patients: Patient[] | undefined, open: (id: string) => void) {
  const seen = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!alerts || !patients) return
    // one pop-up for each person and kind of alert, however many rows arrive; it leaves when the alert closes
    const key = (a: (typeof alerts)[number]) => `alert-${a.patient_id}-${a.type}`
    const stillOpen = new Set(alerts.filter((a) => a.status === 'active').map(key))
    alerts.filter((a) => a.status !== 'active' && !stillOpen.has(key(a))).forEach((a) => toast.remove(key(a)))
    if (!seen.current) { seen.current = new Set(alerts.map((a) => a.id)); return }
    const watched = focusIds(patients, alerts)
    for (const a of alerts) {
      if (seen.current.has(a.id) || a.status !== 'active' || !watched.has(a.patient_id)) continue
      seen.current.add(a.id)
      const urgent = URGENT.includes(a.type)
      const text = `${ALERT[a.type].label} · ${a.patient?.name ?? 'Patient'}`
      toast.custom((t) => (
        <div role="alert" className={cn('red-card flex w-[min(92vw,26rem)] items-center gap-3 rounded-[22px] p-2 shadow-2xl transition-all duration-200', t.visible ? 'opacity-100' : 'translate-x-4 opacity-0')}>
          <Avatar name={a.patient?.name ?? '?'} />
          <b className="min-w-0 flex-1 truncate text-sm">{text}</b>
          <LiquidButton size="sm" variant="beige" onClick={() => { open(a.patient_id); toast.dismiss(t.id) }}>{urgent ? 'Live view' : 'Open'}</LiquidButton>
          <button type="button" aria-label="Close this notice" onClick={() => toast.dismiss(t.id)} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-white/15"><X className="size-4" /></button>
        </div>
      ), { id: key(a), position: window.innerWidth >= 1024 ? 'top-right' : 'top-center', duration: a.type === 'emergency_sos' ? 60000 : urgent ? 12000 : 7000 })
      if (localStorage.getItem('gp-desktop-alerts') === 'on' && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('Guardian Pulse', { body: text, icon: '/logo/mark.png', tag: key(a) })
      }
    }
  }, [alerts, patients, open])
}
