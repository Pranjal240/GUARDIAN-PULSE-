// Copies the signed-in person's current photo address from the sign-in service to their record.
import { currentUser } from '@clerk/nextjs/server'
import { adminDb } from '@/lib/session'

export async function POST() {
  const user = await currentUser()
  if (!user) return Response.json({ error: 'Sign in first' }, { status: 401 })
  const { error } = await adminDb().from('profiles').update({ avatar_url: user.imageUrl }).eq('id', user.id)
  return error ? Response.json({ error: 'Could not save' }, { status: 500 }) : Response.json({ ok: true })
}
