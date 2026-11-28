import { requireArea } from '@/lib/session'

export default async function PatientLayout({ children }: { children: React.ReactNode }) {
  await requireArea('patient')
  return children
}
