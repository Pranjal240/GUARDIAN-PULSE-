// Why a signed-in person still cannot reach their data. Each of these once showed up as a blank page.

export type SetupIssue =
  /** this computer's clock is wrong, so fresh sign-ins are rejected; negative = running behind */
  | { id: 'clock'; minutes: number }
  /** sign-in tokens lack the claim the database needs (Clerk's Supabase integration is off) */
  | { id: 'claim' }
  /** the database does not know the sign-in service (Supabase third-party auth is not set up) */
  | { id: 'trust' }

export function setupIssues({ now, issuedAt, claimRole, error }: {
  now: number
  /** `iat` and `role` of a just-issued session token; leave out when there is none to inspect */
  issuedAt?: number
  claimRole?: string
  /** message from a failed database request */
  error?: string
}): SetupIssue[] {
  const found: SetupIssue[] = []
  if (issuedAt !== undefined) {
    // tokens are cached for up to a minute, so allow a little drift
    const minutes = Math.round((now / 1000 - issuedAt) / 60)
    if (Math.abs(minutes) >= 3) found.push({ id: 'clock', minutes })
    if (claimRole !== 'authenticated') found.push({ id: 'claim' })
  }
  if (error && /suitable key|PGRST30[01]|\bJW[ST]/i.test(error)) found.push({ id: 'trust' })
  return found
}
