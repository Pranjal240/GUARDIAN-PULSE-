import { Activity, AlertCircle, Brain, LifeBuoy, Siren, Waves, Zap, type LucideIcon } from 'lucide-react'
import type { Tone } from '@/components/ui/glass'
import type { AlertType } from '@/lib/data'

export const ALERT: Record<AlertType, { label: string; icon: LucideIcon; tone: Tone }> = {
  emergency_sos: { label: 'SOS emergency', icon: Siren, tone: 'red' },
  cardiac: { label: 'Cardiac issue', icon: Activity, tone: 'red' },
  seizure: { label: 'Seizure detected', icon: Zap, tone: 'red' },
  panic: { label: 'Panic attack', icon: AlertCircle, tone: 'beige' },
  parkinson: { label: 'Tremor detected', icon: Waves, tone: 'beige' },
  ptsd: { label: 'PTSD episode', icon: Brain, tone: 'beige' },
  support_request: { label: 'Support request', icon: LifeBuoy, tone: 'beige' },
  general: { label: 'Alert', icon: AlertCircle, tone: 'dim' },
}
