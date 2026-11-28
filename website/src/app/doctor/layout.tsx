import StaffShell from '@/components/staff/shell'
import { requireArea } from '@/lib/session'

export default async function DoctorLayout({ children }: { children: React.ReactNode }) {
  await requireArea('doctor')
  return <StaffShell area="doctor">{children}</StaffShell>
}
