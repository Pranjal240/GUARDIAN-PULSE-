'use client'

// Who can open which panel: requests, staff accounts and doctor assignments.
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Stethoscope, UserCheck, UserPlus, X, XCircle } from 'lucide-react'
import { useState } from 'react'
import { PersonLine, ago } from '@/components/staff/parts'
import { useStaff } from '@/components/staff/shell'
import { Loading } from '@/components/ui/ecg-loader'
import { Badge, Card, Empty, Head, Problem, Segment } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'
import { actions, useAssignments, usePeople, useRequests } from '@/lib/data'
import { SUPER_ADMIN_EMAIL, type Role } from '@/lib/roles'

export default function Access() {
  const { me, openPatient, openSearch } = useStaff()
  const { data: requests, error } = useRequests()
  const { data: people } = usePeople()
  const { data: assigned } = useAssignments()
  const [tab, setTab] = useState<'pending' | 'history'>('pending')
  const shown = requests?.filter((r) => (tab === 'pending') === (r.status === 'pending')) ?? []
  const staff = people?.filter((p) => p.role === 'admin' || p.role === 'doctor') ?? []
  const doctors = staff // administrators can practise too
  const name = (id: string) => people?.find((p) => p.id === id)?.name ?? 'Unknown'

  const grant = (role: Role) => openSearch((id) => {
    const person = people?.find((p) => p.id === id)
    if (person && window.confirm(`Give ${person.name} ${role} access?`)) actions.setRole(id, role)
  })

  return (<>
    <Card>
      <Head title="Access requests" sub="People asking for a staff panel">
        <Segment label="Requests" value={tab} onChange={setTab} options={[
          { id: 'pending', label: 'Pending', count: requests?.filter((r) => r.status === 'pending').length },
          { id: 'history', label: 'History', count: requests?.filter((r) => r.status !== 'pending').length },
        ]} />
      </Head>
      {error && <Problem message={error} />}
      {!requests ? <Loading /> : shown.length === 0 ? <Empty icon={CheckCircle2} title={tab === 'pending' ? 'All clear' : 'No history yet'} text={tab === 'pending' ? 'No requests are waiting.' : undefined} /> : (
        <ul className="space-y-2">
          <AnimatePresence initial={false}>
            {shown.map((r) => (
              <motion.li key={r.user_id} layout exit={{ opacity: 0, x: 40 }} className="well p-3">
                <PersonLine name={r.name ?? r.email ?? 'Unknown'} url={r.avatar_url} sub={`${r.email ?? ''} · wants ${r.requested_role} access · ${ago(r.requested_at)}`}>
                  {r.status === 'pending' ? (
                    <span className="flex gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
                      <LiquidButton size="sm" variant="accent" onClick={() => actions.reviewRequest(r.user_id, true)}><UserCheck className="size-3.5" />Approve</LiquidButton>
                      <LiquidButton size="sm" variant="destructive" onClick={() => actions.reviewRequest(r.user_id, false)}><XCircle className="size-3.5" />Decline</LiquidButton>
                    </span>
                  ) : <Badge tone={r.status === 'approved' ? 'green' : 'red'}>{r.status === 'approved' ? 'Approved' : 'Declined'}</Badge>}
                </PersonLine>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </Card>

    <div className="grid gap-4 xl:grid-cols-2">
      <Card delay={0.05}>
        <Head title="Staff accounts" sub="Administrators see everything; doctors see assigned patients">
          <LiquidButton size="sm" onClick={() => grant('doctor')}><Stethoscope className="size-3.5" />Add doctor</LiquidButton>
          <LiquidButton size="sm" onClick={() => grant('admin')}><UserPlus className="size-3.5" />Add admin</LiquidButton>
        </Head>
        {!people ? <Loading /> : (
          <ul className="space-y-2">
            {staff.map((p) => {
              const locked = p.id === me.id || p.email === SUPER_ADMIN_EMAIL
              return (
                <li key={p.id} className="well p-3">
                  <PersonLine name={p.name} url={p.avatar_url} sub={p.email}>
                    {locked ? <Badge tone="beige">{p.email === SUPER_ADMIN_EMAIL ? 'Owner' : 'You'}</Badge> : (
                      <Segment<Role> label={`Access for ${p.name}`} value={p.role} options={[{ id: 'admin', label: 'Admin' }, { id: 'doctor', label: 'Doctor' }, { id: 'patient', label: 'Remove' }]}
                        onChange={(role) => { if (role !== p.role && window.confirm(role === 'patient' ? `Remove ${p.name}'s staff access?` : `Make ${p.name} ${role}?`)) actions.setRole(p.id, role) }} />
                    )}
                  </PersonLine>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <Card delay={0.1}>
        <Head title="Doctor assignments" sub="Which patients each doctor cares for" />
        {!people ? <Loading /> : doctors.length === 0 ? <Empty icon={Stethoscope} title="No doctors yet" text="Add a doctor account, then assign patients." /> : (
          <ul className="space-y-3">
            {doctors.map((d) => (
              <li key={d.id} className="well p-3">
                <PersonLine name={d.name} url={d.avatar_url} sub={d.email}>
                  <LiquidButton size="sm" onClick={() => openSearch((patient) => { if (patient !== d.id) actions.assignDoctor(d.id, patient, true) })}><UserPlus className="size-3.5" />Assign</LiquidButton>
                </PersonLine>
                <div className="mt-2 flex flex-wrap gap-2">
                  {assigned?.filter((a) => a.doctor_id === d.id).map((a) => (
                    <span key={a.patient_id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-black/[0.07] py-0.5 pr-0.5 pl-3 text-xs">
                      <button type="button" className="min-h-9 min-w-0 cursor-pointer truncate font-semibold hover:text-bronze" onClick={() => openPatient(a.patient_id)}>{name(a.patient_id)}</button>
                      <button type="button" aria-label={`Remove ${name(a.patient_id)} from ${d.name}`} onClick={() => actions.assignDoctor(d.id, a.patient_id, false)} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-red/25"><X className="size-3.5" /></button>
                    </span>
                  ))}
                  {!assigned?.some((a) => a.doctor_id === d.id) && <span className="text-xs text-muted">No patients assigned.</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  </>)
}
