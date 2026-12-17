'use client'
// 複製一段文字到剪貼簿，按下後短暫顯示「已複製」
import { useState } from 'react'
import { Check, Copy } from '@phosphor-icons/react'

export default function CopyButton({ text, label, copiedLabel }: { text: string; label: string; copiedLabel: string }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {}
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-surface px-3 text-sm font-medium text-gray-700 shadow-sm active:opacity-70"
    >
      {copied ? <Check size={16} weight="bold" /> : <Copy size={16} />}
      <span aria-live="polite">{copied ? copiedLabel : label}</span>
    </button>
  )
}
