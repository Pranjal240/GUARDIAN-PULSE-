'use client'

// The signed-in person's photo (their Google picture to start with) and a way to change it.
import { useUser } from '@clerk/nextjs'
import { Camera, Loader2 } from 'lucide-react'
import { useRef, useState } from 'react'
import toast from 'react-hot-toast'

export default function ProfilePhoto({ size = 56 }: { size?: number }) {
  const { user } = useUser()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const change = async (file: File | undefined) => {
    if (!file || !user) return
    if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type) || file.size > 5 * 1024 * 1024) return void toast.error('Choose a picture under 5 MB (PNG, JPG, WebP or GIF).')
    setBusy(true)
    try {
      await user.setProfileImage({ file })
      await user.reload()
      // copy the new address to the record that doctors and admins see
      const saved = await fetch('/api/me/avatar', { method: 'POST' })
      if (!saved.ok) throw new Error('Saved to your account, but the care team will see it after your next sign-in.')
      toast.success('Photo updated')
    } catch (e) {
      toast.error((e as Error).message || 'Could not change the photo')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" disabled={busy || !user} onClick={() => input.current?.click()} aria-label="Change your photo" title="Change your photo"
        className="group relative shrink-0 cursor-pointer overflow-hidden rounded-full bg-sand shadow-md transition-transform hover:scale-105" style={{ width: size, height: size }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- remote avatar host */}
        {user?.imageUrl && <img src={user.imageUrl} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />}
        <span className={`absolute inset-0 grid place-items-center bg-night/60 text-card transition-opacity ${busy ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'}`}>
          {busy ? <Loader2 className="size-5 animate-spin" /> : <Camera className="size-5" />}
        </span>
      </button>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={(e) => { change(e.target.files?.[0]); e.target.value = '' }} />
    </>
  )
}
