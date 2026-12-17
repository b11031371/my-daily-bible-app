// MCP 功能清單：給使用者看的「可以這樣問」。
// 授權頁、get_started 工具、「使用說明」prompt 都讀這一份，新增工具時記得在這裡補上。
export type CatalogLang = 'zh' | 'en'

interface CatalogItem {
  title: Record<CatalogLang, string>
  // 使用者可以直接照著說的例句
  examples: Record<CatalogLang, string[]>
  // prompt 要從選單點選，不是用問的
  menu?: boolean
}

export const MCP_CATALOG: CatalogItem[] = [
  {
    title: { zh: '今日讀經', en: "Today's reading" },
    examples: { zh: ['今天讀哪裡？', '今天的反思問題是什麼？'], en: ["What's today's reading?", "What's today's reflection question?"] },
  },
  {
    title: { zh: '讀經筆記', en: 'Reading notes' },
    examples: { zh: ['給我看 12 月 14 日的筆記', '這個月有哪些筆記？'], en: ['Show me the note for Dec 14', 'Which notes are there this month?'] },
  },
  {
    title: { zh: '我的進度', en: 'My progress' },
    examples: { zh: ['我連續簽到幾天了？', '我這個月拿了幾分？'], en: ['How many days in a row have I checked in?', 'How many points did I get this month?'] },
  },
  {
    title: { zh: '我的心得', en: 'My reflections' },
    examples: { zh: ['我上個月寫了什麼心得？', '我寫過關於恩典的心得嗎？'], en: ['What did I write last month?', 'Have I written about grace?'] },
  },
  {
    title: { zh: '社群心得', en: 'Community reflections' },
    examples: { zh: ['大家對詩篇有什麼心得？', '小明最近寫了什麼？'], en: ['What have people written about Psalms?', 'What has Amy written lately?'] },
  },
  {
    title: { zh: '簽到', en: 'Check in' },
    examples: { zh: ['我讀完了，幫我簽到', '幫我補簽昨天'], en: ["I've finished reading, check me in", 'Check me in for yesterday'] },
  },
  {
    title: { zh: '發表心得', en: 'Post a reflection' },
    examples: { zh: ['幫我把這段話整理成今天的心得，給我看過再發表'], en: ["Turn this into today's reflection and show me before posting"] },
  },
  {
    title: { zh: '按讚與留言', en: 'Likes and comments' },
    examples: { zh: ['幫小明今天那篇心得按讚', '在小恩那篇心得下留言「為你禱告」'], en: ["Like Amy's reflection from today", 'Comment "Praying for you" on Ben\'s reflection'] },
  },
  {
    title: { zh: '我的屬靈旅程', en: 'My faith journey' },
    examples: { zh: ['幫我回顧這半年的信仰成長', '我最近好像一直在想同一件事，你看得出來嗎？'], en: ['Look back on my faith over the last six months', 'What do I keep thinking about lately?'] },
  },
  {
    title: { zh: '考考我', en: 'Quiz me' },
    examples: { zh: ['從選單點「考考我」，或說「考考我今天的經文」'], en: ['Pick "Quiz me" from the menu, or say "Quiz me on today\'s reading"'] },
    menu: true,
  },
]

// 寫入要另外同意，先講清楚，免得使用者以為壞掉
export const MCP_LIMITS: Record<CatalogLang, string> = {
  zh: '簽到、發表心得、按讚與留言要先允許（授權時勾選，或到 App「設定 → 已連結的 AI 應用」打開）。修改或刪除留言要到 App 裡操作。',
  en: 'Checking in, posting reflections, likes and comments need your permission first (tick them when connecting, or turn them on in Settings → Connected AI apps). Edit or delete comments in the app.',
}

// 純文字版本，給 AI 工具與 prompt 用
export function catalogText(lang: CatalogLang): string {
  const lines = MCP_CATALOG.map(item =>
    `【${item.title[lang]}】\n${item.examples[lang].map(e => `- ${e}`).join('\n')}`)
  return `${lines.join('\n\n')}\n\n${MCP_LIMITS[lang]}`
}
