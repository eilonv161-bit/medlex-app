import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.SUPABASE_URL || ''
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''

export const isSupabaseServerConfigured = Boolean(supabaseUrl && supabaseServiceRoleKey)

export const supabaseAdmin = isSupabaseServerConfigured
  ? createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })
  : null

export function getSupabaseProjectRef() {
  try {
    const url = new URL(supabaseUrl)
    return url.hostname.split('.')[0] || ''
  } catch {
    return ''
  }
}

export function getSupabaseServerConfigSummary() {
  return {
    configured: isSupabaseServerConfigured,
    urlPresent: Boolean(supabaseUrl),
    serviceRolePresent: Boolean(supabaseServiceRoleKey),
    projectRef: getSupabaseProjectRef(),
  }
}
