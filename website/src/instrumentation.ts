export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { ensureTelemetryLoop } = await import('@/lib/telemetry')
    ensureTelemetryLoop()
  }
}
