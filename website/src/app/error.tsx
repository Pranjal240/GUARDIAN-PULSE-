'use client'

import { Problem } from '@/components/ui/glass'
import LiquidButton from '@/components/ui/liquid-button'

export default function ErrorScreen({ error }: { error: Error }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <Problem message={process.env.NODE_ENV === 'development' ? error.message : 'Please try again in a moment.'} />
      {/* a full reload: after an update, the open page's old files no longer exist */}
      <LiquidButton variant="solid" onClick={() => window.location.reload()}>Try again</LiquidButton>
    </div>
  )
}
