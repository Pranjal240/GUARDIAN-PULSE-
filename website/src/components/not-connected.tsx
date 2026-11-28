import Link from 'next/link'
import { Pulse } from '@/components/ui/ecg-loader'

export function NotConnected() {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-4 text-center">
      <div className="glass w-full p-8">
        <Pulse />
        <h1 className="mt-4 text-2xl font-semibold text-bronze">The database isn’t connected yet</h1>
        <p className="mt-3 text-sm text-muted">Add the Supabase address and keys to <code className="text-ink">.env.local</code> and restart the website.</p>
        <Link href="/" className="mt-6 inline-block rounded-full border border-beige/40 px-5 py-2.5 text-sm font-semibold text-bronze">Back to home</Link>
      </div>
    </div>
  )
}
