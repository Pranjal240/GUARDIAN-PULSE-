import Image from 'next/image'
import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="aurora grid min-h-screen place-items-center px-4">
      <div className="glass w-full max-w-md p-8 text-center">
        <Image src="/logo/mark.png" alt="Guardian Pulse" width={72} height={72} className="mx-auto rounded-full" />
        <p className="mt-5 font-display text-6xl font-extrabold text-red">404</p>
        <h1 className="mt-1 text-2xl font-bold">This page is not here</h1>
        <p className="mt-2 text-sm text-muted">The address may be old or mistyped.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3 max-sm:flex-col max-sm:[&>a]:justify-center">
          <Link href="/" className="green-card inline-flex min-h-12 items-center rounded-full px-7 text-sm font-semibold">Go home</Link>
          <Link href="/start" className="inline-flex min-h-12 items-center rounded-full border-[1.5px] border-ink px-7 text-sm font-semibold">Open my panel</Link>
        </div>
      </div>
    </main>
  )
}
