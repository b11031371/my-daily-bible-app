// 使用說明：怎麼把 Sproutiv 連到 Claude、ChatGPT 等 AI。
// 「可以這樣問」與權限說明跟授權頁、get_started 工具共用同一份資料，新增功能時不必改這裡。
import Link from 'next/link'
import { ChatCircleDots, LinkSimple, ListChecks, ShieldCheck } from '@phosphor-icons/react/dist/ssr'
import TitleDivider from '@/components/layout/TitleDivider'
import Card from '@/components/ui/Card'
import CopyButton from '@/components/ui/CopyButton'
import { getServerI18n } from '@/lib/i18n/server'
import { MCP_CATALOG } from '@/lib/mcp/catalog'
import { MCP_SCOPES, SCOPE_LABELS } from '@/lib/mcp/scopes'
import { appUrl } from '@/lib/mcp/links'

const TEXT = {
  zh: {
    title: '在 AI 裡使用 Sproutiv',
    intro: '把 Sproutiv 連到你常用的 AI（例如 Claude、ChatGPT），就能在聊天裡查今天的經文、回顧自己的心得、看大家寫了什麼，也可以請它幫你簽到。',
    urlTitle: '連接器網址',
    copy: '複製',
    copied: '已複製',
    howTitle: '怎麼連接',
    claudeTitle: 'Claude',
    claudeSteps: [
      '在 Claude 網頁版或電腦版打開「設定」→「連接器」。',
      '選「新增自訂連接器」，名稱可以填 Sproutiv，網址貼上上面那一串。',
      '按「連接」，會跳到 Sproutiv 的授權頁：登入後勾選想開放的項目，按「允許」。',
      '在電腦上加好之後，手機的 Claude App 也能用。',
    ],
    chatgptTitle: 'ChatGPT',
    chatgptSteps: [
      '在 ChatGPT 打開「設定」，找到應用程式或連接器的區塊，新增自訂連接器。',
      '貼上上面的網址，依畫面指示連接，然後在 Sproutiv 的授權頁按「允許」。',
      '自訂連接器能不能用、在哪個選單，依你的 ChatGPT 方案與版本而定。',
    ],
    otherTitle: '其他 AI',
    other: '支援 MCP 連接器的 AI 都可以用同一個網址連接。',
    menuNote: '各家 AI 的選單名稱可能會隨改版不同，找不到時可以直接問那個 AI「怎麼新增自訂連接器」。',
    scopesTitle: '授權時的勾選',
    scopesIntro: '讀取是基本權限：讀經筆記、你的進度與心得、社群心得。下面幾項要你勾選才會開放，預設都不勾，之後也能在設定頁隨時開關：',
    askTitle: '連上之後可以這樣問',
    privacyTitle: '隱私與注意事項',
    privacy: [
      '你問的內容和查到的資料（包含社群心得）會傳送到你使用的 AI 服務，並適用該服務的資料政策。',
      '各家 AI 有自己的年齡規定，請依那個服務的規定使用。',
      'AI 偶爾會出錯。發表心得或留言前，它會先給你看內容，確認沒問題再同意。',
      '不想用了，可以到「設定 → 已連結的 AI 應用」中斷連結。',
    ],
    back: '回到設定',
  },
  en: {
    title: 'Use Sproutiv in your AI app',
    intro: "Connect Sproutiv to the AI you already use (like Claude or ChatGPT) to look up today's reading, look back on your reflections, see what others wrote, and even check in, right from the chat.",
    urlTitle: 'Connector URL',
    copy: 'Copy',
    copied: 'Copied',
    howTitle: 'How to connect',
    claudeTitle: 'Claude',
    claudeSteps: [
      'In Claude on the web or desktop, open Settings → Connectors.',
      'Choose "Add custom connector". Name it Sproutiv and paste the URL above.',
      'Press Connect. On the Sproutiv page, sign in, tick what you want to allow, and press Allow.',
      'Once added on your computer, it also works in the Claude mobile app.',
    ],
    chatgptTitle: 'ChatGPT',
    chatgptSteps: [
      'In ChatGPT, open Settings and find the apps or connectors section to add a custom connector.',
      'Paste the URL above, follow the steps, then press Allow on the Sproutiv page.',
      'Whether custom connectors are available, and where, depends on your ChatGPT plan and version.',
    ],
    otherTitle: 'Other AI apps',
    other: 'Any AI app that supports MCP connectors can use the same URL.',
    menuNote: "Menu names change between versions. If you can't find it, ask that AI how to add a custom connector.",
    scopesTitle: 'What you can allow',
    scopesIntro: 'Reading is always included: notes, your progress and reflections, and community reflections. These are off unless you tick them, and you can change them anytime in Settings:',
    askTitle: 'Things to ask once connected',
    privacyTitle: 'Privacy and good to know',
    privacy: [
      'What you ask and what it looks up (including community reflections) is sent to your AI service and covered by its data policy.',
      'Each AI service has its own age requirements. Please follow them.',
      'AI can make mistakes. Before posting a reflection or comment it will show you the text. Check it before agreeing.',
      'To stop, disconnect it in Settings → Connected AI apps.',
    ],
    back: 'Back to Settings',
  },
}

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <Card className="space-y-3">
      <h2 className="flex items-center gap-2 text-base font-bold text-gray-900">
        <span className="text-heading">{icon}</span>
        {title}
      </h2>
      {children}
    </Card>
  )
}

function Steps({ title, steps }: { title: string; steps: string[] }) {
  return (
    <div>
      <h3 className="text-sm font-bold text-gray-800 mb-1.5">{title}</h3>
      <ol className="space-y-1.5">
        {steps.map((step, i) => (
          <li key={i} className="flex gap-2.5 text-sm text-gray-700 leading-relaxed">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-light text-xs font-bold text-heading">{i + 1}</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

export default async function AiGuidePage() {
  const { locale, t } = await getServerI18n()
  const lang = locale === 'en' ? 'en' : 'zh'
  const text = TEXT[lang]
  const mcpUrl = appUrl('/api/mcp')

  return (
    <div className="max-w-lg mx-auto px-4 pt-6 pb-8 space-y-5">
      <div className="flex items-center gap-3">
        <Link href="/settings" transitionTypes={['nav-back']} aria-label={t('common.back')} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-gray-400 hover:text-gray-600 active:opacity-50 text-lg">‹</Link>
        <h1 className="page-title font-bold text-heading">{text.title}</h1>
      </div>
      <TitleDivider />

      <p className="text-sm text-gray-700 leading-relaxed px-1">{text.intro}</p>

      <Section icon={<LinkSimple size={20} weight="bold" />} title={text.urlTitle}>
        <div className="flex items-center gap-2 rounded-xl bg-primary-light p-2 pl-3">
          <span className="flex-1 min-w-0 break-all font-mono text-sm text-gray-800 select-all">{mcpUrl}</span>
          <CopyButton text={mcpUrl} label={text.copy} copiedLabel={text.copied} />
        </div>
      </Section>

      <Section icon={<ListChecks size={20} weight="bold" />} title={text.howTitle}>
        <Steps title={text.claudeTitle} steps={text.claudeSteps} />
        <Steps title={text.chatgptTitle} steps={text.chatgptSteps} />
        <div>
          <h3 className="text-sm font-bold text-gray-800 mb-1">{text.otherTitle}</h3>
          <p className="text-sm text-gray-700">{text.other}</p>
        </div>
        <p className="text-xs text-gray-500">{text.menuNote}</p>
      </Section>

      <Section icon={<ShieldCheck size={20} weight="bold" />} title={text.scopesTitle}>
        <p className="text-sm text-gray-700 leading-relaxed">{text.scopesIntro}</p>
        <ul className="space-y-2">
          {MCP_SCOPES.map(scope => (
            <li key={scope} className="rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-800">
              {SCOPE_LABELS[scope][lang].label}
              <span className="block text-xs text-gray-500">{SCOPE_LABELS[scope][lang].hint}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section icon={<ChatCircleDots size={20} weight="bold" />} title={text.askTitle}>
        <ul className="space-y-3">
          {MCP_CATALOG.map(item => (
            <li key={item.title.zh}>
              <span className="text-xs font-medium text-gray-500">{item.title[lang]}</span>
              {item.examples[lang].map(example => (
                <span key={example} className="mt-1 block w-fit max-w-full rounded-2xl rounded-tl-sm bg-primary-light px-3 py-1.5 text-sm text-gray-800">
                  {example}
                </span>
              ))}
            </li>
          ))}
        </ul>
      </Section>

      <Section icon={<ShieldCheck size={20} weight="duotone" />} title={text.privacyTitle}>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-gray-700 leading-relaxed">
          {text.privacy.map(line => <li key={line}>{line}</li>)}
        </ul>
      </Section>

      <Link href="/settings" transitionTypes={['nav-back']} className="block text-center text-sm text-gray-500 underline underline-offset-2 min-h-11 leading-[2.75rem]">
        {text.back}
      </Link>
    </div>
  )
}
