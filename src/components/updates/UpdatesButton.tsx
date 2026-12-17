'use client'
// 近期更新公告的小圖示：點了才跳出公告視窗，有沒看過的公告時加小紅點。
// 內容在 src/lib/announcements.ts。用原生 <dialog>：Esc 關閉、焦點鎖在視窗裡都由瀏覽器處理。
import { useRef } from 'react'
import Link from 'next/link'
import { Megaphone, X } from '@phosphor-icons/react'
import { useI18n } from '@/components/i18n/I18nProvider'
import { formatDate } from '@/lib/utils'
import { ANNOUNCEMENTS } from '@/lib/announcements'
import { useUpdateSeen } from './useUpdateSeen'

// sky：放在首頁天空上，圖示顏色跟標題一樣隨天色變化
export default function UpdatesButton({ variant = 'plain' }: { variant?: 'plain' | 'sky' }) {
  const { t, locale } = useI18n()
  const { unseen, markSeen } = useUpdateSeen()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const lang = locale === 'en' ? 'en' : 'zh'
  if (ANNOUNCEMENTS.length === 0) return null

  const open = () => {
    dialogRef.current?.showModal()
    markSeen()
  }
  const close = () => dialogRef.current?.close()

  const label = unseen ? `${t('updates.title')}（${t('updates.newBadge')}）` : t('updates.title')

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label={label}
        aria-haspopup="dialog"
        title={t('updates.title')}
        className={
          variant === 'sky'
            ? 'sky-title relative flex min-h-11 min-w-11 items-center justify-center rounded-xl active:opacity-50'
            : 'relative flex min-h-11 min-w-11 items-center justify-center text-gray-400 hover:text-gray-600 active:opacity-50'
        }
      >
        <Megaphone aria-hidden="true" size={22} weight={variant === 'sky' ? 'duotone' : 'regular'} />
        {unseen && <span aria-hidden className="absolute right-2 top-2.5 h-2 w-2 rounded-full bg-danger ring-2 ring-surface" />}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="updates-dialog-title"
        // 點視窗外的暗色背景就關閉（點到的是 dialog 本身而不是裡面的內容）
        onClick={e => { if (e.target === e.currentTarget) close() }}
        className="m-auto w-[calc(100%-2rem)] max-w-md max-h-[80dvh] rounded-2xl border border-gray-100 bg-surface p-0 text-gray-900 shadow-xl backdrop:bg-black/40"
      >
        <div className="flex max-h-[80dvh] flex-col">
          <div className="flex items-center justify-between border-b border-gray-100 py-1 pl-5 pr-1">
            <h2 id="updates-dialog-title" className="flex items-center gap-2 text-base font-bold text-heading">
              <Megaphone aria-hidden="true" size={20} weight="duotone" />
              {t('updates.title')}
            </h2>
            <button
              type="button"
              onClick={close}
              aria-label={t('updates.close')}
              className="flex min-h-11 min-w-11 items-center justify-center text-gray-400 hover:text-gray-600 active:opacity-50"
            >
              <X size={18} weight="bold" />
            </button>
          </div>

          <div className="space-y-5 overflow-y-auto px-5 py-4">
            {ANNOUNCEMENTS.map((a, i) => (
              <section key={a.id} className={i > 0 ? 'space-y-2.5 border-t border-gray-100 pt-5' : 'space-y-2.5'}>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-500">{formatDate(a.date, locale)}</span>
                    {i === 0 && (
                      <span className="rounded-full bg-primary-light px-2 py-0.5 text-[10px] font-medium text-heading">{t('updates.latest')}</span>
                    )}
                  </div>
                  <h3 className="mt-1 text-[15px] font-bold text-gray-900">{a.title[lang]}</h3>
                </div>
                <ul className="list-disc space-y-1.5 pl-5 text-sm text-gray-700 leading-relaxed">
                  {a.items[lang].map(item => <li key={item}>{item}</li>)}
                </ul>
                {a.link && (
                  <Link
                    href={a.link.href}
                    transitionTypes={['nav-forward']}
                    onClick={close}
                    className="flex min-h-11 items-center justify-between rounded-xl bg-primary-light px-3 text-sm font-medium text-gray-800 active:opacity-70"
                  >
                    {a.link.label[lang]}
                    <span className="text-gray-400 text-lg" aria-hidden>›</span>
                  </Link>
                )}
              </section>
            ))}
          </div>
        </div>
      </dialog>
    </>
  )
}
