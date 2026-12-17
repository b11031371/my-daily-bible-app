'use client'
// 設定頁「已連結的 AI 應用」：列出授權過的 AI 用戶端，逐項開關寫入權限、中斷連結。
import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useI18n } from '@/components/i18n/I18nProvider'
import Card from '@/components/ui/Card'
import { MCP_SCOPES, SCOPE_LABELS, type McpScope } from '@/lib/mcp/scopes'
import { disconnectAiApp, setAiAppScope } from '@/app/(app)/settings/ai-apps-actions'

export interface AiApp {
  clientId: string
  name: string
  grantedAt: string
  scopes: McpScope[]
}

function Switch({ checked, label, disabled, onChange }: { checked: boolean; label: string; disabled: boolean; onChange: () => void }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
        checked ? 'bg-primary' : 'bg-gray-200'
      }`}
    >
      <span className={`inline-block h-4 w-4 transform rounded-full bg-surface shadow transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  )
}

function AppRow({ app }: { app: AiApp }) {
  const { t, locale } = useI18n()
  const lang = locale === 'en' ? 'en' : 'zh'
  const [scopes, setScopes] = useState(app.scopes)
  const [pending, startTransition] = useTransition()
  const [failed, setFailed] = useState(false)

  function toggle(scope: McpScope) {
    const enabled = !scopes.includes(scope)
    const previous = scopes
    setScopes(enabled ? [...scopes, scope] : scopes.filter(s => s !== scope))
    setFailed(false)
    startTransition(async () => {
      const { ok } = await setAiAppScope(app.clientId, scope, enabled)
      if (!ok) {
        setScopes(previous)
        setFailed(true)
      }
    })
  }

  function disconnect() {
    if (!confirm(t('settings.aiAppsDisconnectConfirm', { name: app.name }))) return
    setFailed(false)
    startTransition(async () => {
      const { ok } = await disconnectAiApp(app.clientId)
      if (!ok) setFailed(true)
    })
  }

  return (
    <li className="px-4 py-3 space-y-2">
      <div>
        <p className="text-sm font-bold text-gray-900 break-all">{app.name}</p>
        <p className="text-xs text-gray-500">
          {t('settings.aiAppsConnectedOn', { date: app.grantedAt.split('T')[0] })}
        </p>
        <p className="text-xs text-gray-500 mt-1">{t('settings.aiAppsReadAlways')}</p>
      </div>
      {MCP_SCOPES.map(scope => (
        <div key={scope} className="flex items-center justify-between gap-3 min-h-11">
          <span className="text-sm text-gray-800">
            {SCOPE_LABELS[scope][lang].label}
            <span className="block text-xs text-gray-500">{SCOPE_LABELS[scope][lang].hint}</span>
          </span>
          <Switch
            checked={scopes.includes(scope)}
            label={SCOPE_LABELS[scope][lang].label}
            disabled={pending}
            onChange={() => toggle(scope)}
          />
        </div>
      ))}
      <div className="flex items-center justify-between gap-3">
        {failed ? <span role="alert" className="text-xs text-danger">{t('settings.aiAppsFail')}</span> : <span />}
        <button onClick={disconnect} disabled={pending} className="min-h-11 text-sm text-danger disabled:opacity-50">
          {t('settings.aiAppsDisconnect')}
        </button>
      </div>
    </li>
  )
}

export default function ConnectedAiApps({ apps, mcpUrl }: { apps: AiApp[]; mcpUrl: string }) {
  const { t } = useI18n()
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="section-band px-4 py-3">
        <p className="text-base font-bold text-gray-900">{t('settings.aiApps')}</p>
      </div>
      {apps.length > 0 ? (
        <ul className="divide-y divide-gray-100">
          {apps.map(app => <AppRow key={app.clientId} app={app} />)}
        </ul>
      ) : (
        <div className="p-4 space-y-2">
          <p className="text-sm text-gray-700">{t('settings.aiAppsEmpty')}</p>
          <p className="text-xs text-gray-500">{t('settings.aiAppsUrl')}</p>
          <p className="text-sm font-mono break-all select-all text-gray-800">{mcpUrl}</p>
        </div>
      )}
      <Link
        href="/settings/ai"
        transitionTypes={['nav-forward']}
        className="flex min-h-11 items-center justify-between border-t border-gray-100 px-4 py-3 text-sm font-medium text-gray-800 active:opacity-70"
      >
        {t('settings.aiAppsGuide')}
        <span className="text-gray-300 text-lg" aria-hidden>›</span>
      </Link>
    </Card>
  )
}
