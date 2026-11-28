import StaffShell from '@/components/staff/shell'
import { requireArea } from '@/lib/session'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireArea('admin')
  return <StaffShell area="admin">{children}</StaffShell>
}
