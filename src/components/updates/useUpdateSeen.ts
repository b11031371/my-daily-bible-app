'use client'
// 使用者看過最新公告沒有。存在 localStorage，伺服器端不知道，
// 所以第一次畫面一律當作「看過」（不顯示），掛載後才決定，避免畫面閃一下又消失。
import { useCallback, useEffect, useState } from 'react'
import { ANNOUNCEMENT_SEEN_KEY, LATEST_ANNOUNCEMENT_ID } from '@/lib/announcements'

const EVENT = 'bible-updates-seen-change'

function readUnseen(): boolean {
  try {
    return !!LATEST_ANNOUNCEMENT_ID && localStorage.getItem(ANNOUNCEMENT_SEEN_KEY) !== LATEST_ANNOUNCEMENT_ID
  } catch {
    return false
  }
}

export function markUpdatesSeen() {
  try {
    localStorage.setItem(ANNOUNCEMENT_SEEN_KEY, LATEST_ANNOUNCEMENT_ID)
    window.dispatchEvent(new Event(EVENT))
  } catch {}
}

export function useUpdateSeen() {
  const [unseen, setUnseen] = useState(false)
  useEffect(() => {
    const sync = () => setUnseen(readUnseen())
    sync()
    window.addEventListener(EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  const markSeen = useCallback(() => markUpdatesSeen(), [])
  return { unseen, markSeen }
}
