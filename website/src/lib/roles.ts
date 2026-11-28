// Who may open which panel. The database enforces the same rules (supabase/migrations).

/** Always an admin and cannot be demoted. Must match set_role() in the migration. */
export const SUPER_ADMIN_EMAIL = 'pranjalmishra2409@gmail.com'

export type Role = 'patient' | 'doctor' | 'admin' | 'pending'
export type StaffRole = 'admin' | 'doctor'
export type Area = 'patient' | 'doctor' | 'admin'

export function decideAccess(input: {
  isSuper?: boolean
  /** current role; undefined for a brand-new account */
  role?: Role
  /** what the person picked on the sign-in screen */
  wanted: 'patient' | StaffRole
  requestStatus?: 'pending' | 'approved' | 'rejected'
}): { role: Role; request?: StaffRole } {
  const { isSuper, role = 'patient', wanted, requestStatus } = input
  if (isSuper) return { role: 'admin' }
  if (role !== 'patient' || wanted === 'patient') return { role }
  // choosing a staff panel never grants it: it asks an admin
  return requestStatus === 'pending' ? { role: 'pending' } : { role: 'pending', request: wanted }
}

export const homeFor = (role: Role) =>
  ({ admin: '/dashboard', doctor: '/doctor', pending: '/pending-admin', patient: '/patient' })[role]

export const canOpen = (role: Role, area: Area) =>
  role === 'admin' || (area === 'doctor' ? role === 'doctor' : area === 'patient' && (role === 'patient' || role === 'pending'))

export const AREAS = ['admin', 'doctor', 'patient'] as const satisfies readonly Area[]
export const AREA_HOME: Record<Area, string> = { admin: '/dashboard', doctor: '/doctor', patient: '/patient' }

/** The panels an account may switch between. */
export const areasFor = (role: Role): Area[] => AREAS.filter((a) => canOpen(role, a))

/** The panel a path on this site belongs to; nothing for other addresses, including other sites. */
export const areaOfPath = (path?: string | null): Area | undefined => {
  const first = path?.match(/^\/(dashboard|doctor|patient)(\/[a-z0-9-]+)*\/?$/i)?.[1]
  return first === 'dashboard' ? 'admin' : (first as Area | undefined)
}

/**
 * Where a sign-in lands: the page that was asked for, else the panel that was picked, whenever the
 * account may open it, otherwise its own panel.
 */
export const destination = (role: Role, picked?: Area, to?: string) => {
  const wanted = areaOfPath(to)
  if (to && wanted && canOpen(role, wanted)) return to
  return picked && canOpen(role, picked) ? AREA_HOME[picked] : homeFor(role)
}
