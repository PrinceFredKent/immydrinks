import { supabase } from '@/lib/supabase'

export type StoreSettings = {
  mtn_mobile_money: string
  airtel_money: string
}

export const emptyStoreSettings: StoreSettings = {
  mtn_mobile_money: '',
  airtel_money: '',
}

export async function fetchStoreSettings(): Promise<StoreSettings> {
  if (!supabase) return emptyStoreSettings
  const { data, error } = await supabase
    .from('store_settings')
    .select('mtn_mobile_money, airtel_money')
    .eq('id', 1)
    .maybeSingle()
  if (error) throw error
  return data ?? emptyStoreSettings
}

export async function saveStoreSettings(settings: StoreSettings) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase
    .from('store_settings')
    .update(settings)
    .eq('id', 1)
  if (error) throw error
}
