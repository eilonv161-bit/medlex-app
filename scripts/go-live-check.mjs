import process from 'node:process'

const target = (process.env.MEDLEX_PUBLIC_URL || 'http://127.0.0.1:3001').replace(/\/$/, '')

async function fetchJson(pathname) {
  const response = await fetch(`${target}${pathname}`)
  const payload = await response.json().catch(() => null)
  return { status: response.status, ok: response.ok, payload }
}

async function run() {
  const health = await fetchJson('/api/health')
  const ready = await fetchJson('/api/health/ready')

  if (!health.ok) {
    console.error('Health check failed:', health.status, health.payload)
    process.exit(1)
  }

  if (!ready.ok || !ready.payload?.ok) {
    console.error('Go-live readiness is not green yet.')
    console.error(JSON.stringify(ready.payload || ready, null, 2))
    process.exit(1)
  }

  console.log('Go-live readiness passed.')
  console.log(JSON.stringify(ready.payload, null, 2))
}

run().catch((error) => {
  console.error('Failed to run go-live check:', error instanceof Error ? error.message : String(error))
  process.exit(1)
})
