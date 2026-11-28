import type { Metadata, Viewport } from 'next'
import { ClerkProvider } from '@clerk/nextjs'
import { Bricolage_Grotesque, Figtree, JetBrains_Mono } from 'next/font/google'
import { Toaster } from 'react-hot-toast'
import './globals.css'

// self-hosted by Next: a CSS @import of Google Fonts never reached the built stylesheet
const display = Bricolage_Grotesque({ subsets: ['latin'], axes: ['opsz'], variable: '--ff-display' })
const body = Figtree({ subsets: ['latin'], variable: '--ff-body' })
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--ff-mono' })

export const metadata: Metadata = {
  title: 'Guardian Pulse | Medical Monitoring Platform',
  description: 'Real-time heart, vitals and emergency monitoring for patients and their care teams.',
}
// "cover" lets the bottom bar pad itself clear of the home indicator
// the on-screen keyboard shrinks the page, so a chat box stays above it
export const viewport: Viewport = { themeColor: '#15110d', viewportFit: 'cover', interactiveWidget: 'resizes-content' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      appearance={{
        variables: {
          colorPrimary: '#17613c',
          colorPrimaryForeground: '#fbf5ea',
          colorBackground: '#f5ecdc',
          colorInput: '#fbf5ea',
          colorInputForeground: '#17120d',
          colorForeground: '#17120d',
          colorMutedForeground: '#5f5345',
          colorNeutral: '#17120d',
          colorDanger: '#bf2e28',
          colorSuccess: '#17613c',
          borderRadius: '14px',
          fontFamily: 'var(--ff-body), sans-serif',
        },
      }}
    >
      <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`} suppressHydrationWarning>
        <body suppressHydrationWarning>
          {children}
          <Toaster position="top-center" containerStyle={{ top: 84 }} toastOptions={{
            style: { background: '#15110d', color: '#f5ecdc', borderRadius: 999, boxShadow: '0 18px 40px -16px rgba(20,12,5,0.6)' },
            success: { iconTheme: { primary: '#5fd697', secondary: '#15110d' } },
            error: { iconTheme: { primary: '#ff6a60', secondary: '#15110d' } },
          }} />
        </body>
      </html>
    </ClerkProvider>
  )
}
