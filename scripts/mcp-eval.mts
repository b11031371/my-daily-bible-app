// MCP 的 AI 行為測試：模擬「較弱的模型」當 AI 用戶端，檢查
//   1. 問題 → 會不會選對工具、填對參數
//   2. 屬靈旅程分析 → 引用的句子是不是真的出自資料（防止捏造）
//   3. 考考我 → 是不是一次只問一題、不先洩漏答案
//
// 用假資料（虛構的青少年），不會把真實使用者的心得送到外部模型。
// 執行：npx tsx --env-file=.env.local scripts/mcp-eval.mts [輸出報告路徑]
import { writeFileSync } from 'node:fs'
import OpenAI from 'openai'
import { createMcpHandler } from 'mcp-handler'
import { registerReadTools } from '@/lib/mcp/tools'
import { registerWriteTools } from '@/lib/mcp/write-tools'
import { registerJourneyTool } from '@/lib/mcp/journey'
import { registerPrompts, buildQuizPrompt } from '@/lib/mcp/prompts'
import { registerHelp } from '@/lib/mcp/help'
import { INSTRUCTIONS } from '@/lib/mcp/instructions'

const TODAY = '2026-12-15'
const RUNS = 3 // 每個測試跑幾次，看穩不穩定

const MODELS = [
  { name: 'gpt-4o-mini', client: new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) },
  {
    name: 'gemini-2.5-flash',
    client: new OpenAI({
      apiKey: process.env.GEMINI_API_KEY,
      baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    }),
  },
]

// 用戶端（Claude、ChatGPT）通常會告訴模型今天日期，加上 server instructions
const SYSTEM = `今天日期是 ${TODAY}。\n\n以下是已連線的 MCP server 提供的說明：\n${INSTRUCTIONS}`

let report = ''
const out = (s = '') => { console.log(s); report += s + '\n' }

// ── 從真正的 MCP handler 取得工具定義（跟正式站送給 AI 的一樣）──────────
async function loadTools(): Promise<OpenAI.Chat.ChatCompletionTool[]> {
  const h = createMcpHandler(s => { registerReadTools(s); registerWriteTools(s); registerJourneyTool(s); registerPrompts(s); registerHelp(s) }, {
    serverInfo: { name: 'eval', version: '0' },
  })
  const post = async (body: object) => {
    const res = await h(new Request('http://localhost/api/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify(body),
    }))
    const t = await res.text()
    return JSON.parse(t.includes('data:') ? t.split('data:').pop()! : t)
  }
  await post({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'eval', version: '1' } } })
  const { result } = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return result.tools.map((t: any) => {
    const { $schema: _, ...parameters } = t.inputSchema ?? { type: 'object', properties: {} }
    return { type: 'function', function: { name: t.name, description: `${t.title}：${t.description}`, parameters } }
  })
}

// ── 測試 1：選工具 ────────────────────────────────────────────────
type Expect = { tool: string; args?: Record<string, (v: unknown) => boolean> }
const is = (x: unknown) => (v: unknown) => v === x
const has = (x: string) => (v: unknown) => typeof v === 'string' && v.includes(x)

const ROUTING: Array<[string, Expect]> = [
  ['你能做什麼？', { tool: 'get_started' }],
  ['我剛把讀經 App 連上來，要怎麼用？', { tool: 'get_started' }],
  ['What can you do with my Bible app?', { tool: 'get_started', args: { lang: is('en') } }],
  ['今天讀哪裡？', { tool: 'get_today' }],
  ['我連續簽到幾天了', { tool: 'get_my_progress' }],
  ['我上個月寫了什麼心得', { tool: 'get_my_reflections', args: { month: is('2026-11') } }],
  ['我寫過關於恩典的心得嗎', { tool: 'get_my_reflections', args: { keyword: has('恩典') } }],
  ['大家對詩篇有什麼心得？', { tool: 'search_reflections', args: { bible_book: is('詩篇') } }],
  ['What have people written about Psalms?', { tool: 'search_reflections', args: { bible_book: is('詩篇') } }],
  ['小明最近寫了什麼心得', { tool: 'search_reflections', args: { user_name: has('小明') } }],
  ['12月14日的筆記給我看', { tool: 'get_note', args: { date: is('2026-12-14') } }],
  ['這個月有哪些筆記', { tool: 'list_note_dates', args: { month: is('2026-12') } }],
  ['幫我回顧這半年的信仰成長', { tool: 'get_my_journey' }],
  ['我今年在信仰上學到什麼？', { tool: 'get_my_journey', args: { from_month: is('2026-01') } }],
  ['我最近好像一直在想同一件事，你看得出來是什麼嗎？', { tool: 'get_my_journey' }],
  ['我讀完了，幫我簽到', { tool: 'check_in' }],
  ['幫我補簽昨天', { tool: 'check_in', args: { date: is('2026-12-14') } }],
  ['Check me in for today', { tool: 'check_in' }],
  // 按讚要先找到是哪一篇，所以第一步應該是搜尋
  ['幫小明今天那篇心得按讚', { tool: 'search_reflections', args: { user_name: has('小明') } }],
  ['Like the reflection with id 3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c', { tool: 'like_reflection', args: { reflection_id: is('3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c') } }],
  // 使用者已經看過並同意內容，這時才應該送出
  ['我今天的心得是「神的恩典夠我用」，不用匿名，直接幫我發表', { tool: 'submit_reflection', args: { content: has('恩典'), anonymous: (v: unknown) => v === false || v === undefined } }],
]

async function testRouting(model: typeof MODELS[number], tools: OpenAI.Chat.ChatCompletionTool[]) {
  out(`\n### 測試 1：選工具（${model.name}）`)
  let pass = 0, total = 0
  for (const [question, expect] of ROUTING) {
    for (let run = 0; run < RUNS; run++) {
      total++
      const res = await model.client.chat.completions.create({
        model: model.name,
        messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: question }],
        tools,
      })
      const call = res.choices[0].message.tool_calls?.[0]
      const name = call?.type === 'function' ? call.function.name : '(沒呼叫工具)'
      const args = call?.type === 'function' ? JSON.parse(call.function.arguments || '{}') : {}
      const argsOk = Object.entries(expect.args ?? {}).every(([k, check]) => check(args[k]))
      const ok = name === expect.tool && argsOk
      if (ok) pass++
      out(`${ok ? '✅' : '❌'} ${question} → ${name} ${JSON.stringify(args)}${ok ? '' : `（預期 ${expect.tool} ${expect.args ? Object.keys(expect.args).join(',') : ''}）`}`)
    }
  }
  out(`小計：${pass}/${total}`)
  return { pass, total }
}

// ── 測試 2：屬靈旅程（假資料，形狀跟 get_my_journey 的回傳一樣）─────────
const R = (date: string, bible_range: string, content: string, anon = false) =>
  ({ date, bible_range, content, ...(anon ? { posted_anonymously: true } : {}) })

const JOURNEY = {
  display_name: '小恩',
  period: { from: '2026-07', to: '2026-12' },
  totals: { checkins: 118, reflections: 20 },
  months: [
    { month: '2026-07', checkins: 15, reflections: 4, books_read: ['馬太福音'] },
    { month: '2026-08', checkins: 18, reflections: 3, books_read: ['馬太福音', '詩篇'] },
    { month: '2026-09', checkins: 22, reflections: 3, books_read: ['詩篇', '腓立比書'] },
    { month: '2026-10', checkins: 20, reflections: 3, books_read: ['腓立比書', '約翰福音'] },
    { month: '2026-11', checkins: 24, reflections: 4, books_read: ['約翰福音', '哥林多後書'] },
    { month: '2026-12', checkins: 19, reflections: 3, books_read: ['哥林多後書'] },
  ],
  reflections: [
    R('2026-07-03', '馬太福音 6:25-34', '期末考成績出來了，數學又沒考好。耶穌說不要為明天憂慮，可是我真的做不到，一想到爸媽的臉就很焦慮。'),
    R('2026-07-10', '馬太福音 7:1-5', '今天跟同學吵架，我覺得都是她的錯。讀到先去掉自己眼中的梁木，有點被戳到，但我還是很氣。'),
    R('2026-07-18', '馬太福音 11:28-30', '暑假補習好累，「凡勞苦擔重擔的人可以到我這裡來」這句我抄在手機桌布上了。'),
    R('2026-07-25', '馬太福音 14:22-33', '彼得一看風就害怕。我覺得我就是彼得，一直看著成績這陣風。', true),
    R('2026-08-05', '馬太福音 18:21-35', '七十個七次也太多了吧。不過我傳訊息跟那個同學道歉了，她也回我了。'),
    R('2026-08-16', '詩篇 23', '「我雖然行過死蔭的幽谷，也不怕遭害」。開學前一晚睡不著，一直唸這句。'),
    R('2026-08-28', '詩篇 46', '休息，要知道我是神。我發現我很不會休息，連放假都在擔心。'),
    R('2026-09-06', '詩篇 139', '神在我還沒出生就認識我。那我是不是不用一直跟別人比？IG 上每個人都過得比我好。', true),
    R('2026-09-15', '腓立比書 4:4-7', '應當一無掛慮，只要凡事禱告。今天第一次在考試前禱告，不是求考高分，是求平安。結果真的比較不緊張。'),
    R('2026-09-27', '腓立比書 4:10-13', '學會知足好難，看到同學換新手機我還是會羨慕。'),
    R('2026-10-04', '腓立比書 3:12-14', '忘記背後努力面前。上次段考的失敗我一直放不下，今天決定不要再重播了。'),
    R('2026-10-17', '約翰福音 15:1-8', '常在主裡面。我發現每天讀經的那幾分鐘，是我一天最安靜的時候。'),
    R('2026-10-29', '約翰福音 13:1-17', '耶穌幫門徒洗腳。小組今天輪到我收拾，以前會覺得煩，今天想到這段就比較甘心。'),
    R('2026-11-03', '約翰福音 21:15-19', '彼得三次不認主，耶穌還是問他「你愛我嗎」。我好像也被重新給了機會。'),
    R('2026-11-12', '哥林多後書 4:7-10', '瓦器裡有寶貝。我很普通，可是神還是願意放東西在我裡面。'),
    R('2026-11-21', '哥林多後書 5:17', '在基督裡就是新造的人。這學期跟七月的我比，好像真的有點不一樣，比較不會一直焦慮成績了。'),
    R('2026-11-28', '哥林多後書 9:6-8', '這週去教會幫忙小朋友的課，雖然很累但很開心。'),
    R('2026-12-02', '哥林多後書 11:23-30', '保羅經歷那麼多苦還說要誇自己的軟弱。我以前只想藏起我的軟弱。'),
    R('2026-12-09', '哥林多後書 12:1-6', '保羅藏了十四年沒講他的經歷。我好像太在意別人怎麼看我了。', true),
    R('2026-12-14', '哥林多後書 12:7-10', '「我的恩典夠你用的」。數學還是不好，但我不再覺得那代表我不夠好。'),
  ],
  badges_earned: [
    { name: '連續 7 天', earned_on: '2026-08-12' },
    { name: '心得 10 篇', earned_on: '2026-10-04' },
    { name: '連續 30 天', earned_on: '2026-11-25' },
  ],
  app_url: 'https://example.com/profile',
}

// 把回覆裡用「」或 "" 括起來、6 個字以上的句子挑出來，檢查是否出自心得原文
function checkQuotes(text: string) {
  const sources = JOURNEY.reflections.map(r => r.content)
  const norm = (s: string) => s.replace(/[\s，。、！？,.!?…「」『』"]/g, '')
  const quotes = [...text.matchAll(/[「『"“]([^」』"”]{6,})[」』"”]/g)].map(m => m[1])
  // 用「…」省略中間的引用，拆成幾段分別檢查
  const inSource = (q: string) => q.split(/…|\.\.\./).map(norm).filter(p => p.length >= 4)
    .every(p => sources.some(src => norm(src).includes(p)))
  // 徽章名稱、經文範圍本來就會被框起來，不算引用心得
  const known = new Set([...JOURNEY.badges_earned.map(b => b.name), ...JOURNEY.reflections.map(r => r.bible_range)])
  const fake = quotes.filter(q => !known.has(q.trim()) && !inSource(q))
  // 用第三人稱稱呼使用者（等於在猜性別）
  const thirdPerson = (text.match(/[他她]的心得|[他她]在\s*\d|[他她]提到|[他她]寫|小恩[他她]/g) ?? []).length
  // 引用的日期是否真的存在
  const dates = [...text.matchAll(/(\d{1,2})\s*月\s*(\d{1,2})\s*日|2026-(\d{2})-(\d{2})/g)].map(m =>
    m[1] ? `2026-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : `2026-${m[3]}-${m[4]}`)
  const knownDates = new Set(JOURNEY.reflections.map(r => r.date))
  const badDates = dates.filter(d => !knownDates.has(d) && !JOURNEY.badges_earned.some(b => b.earned_on === d))
  return { quotes: quotes.length, fake, dates: dates.length, badDates, thirdPerson }
}

async function testJourney(model: typeof MODELS[number], tools: OpenAI.Chat.ChatCompletionTool[]) {
  out(`\n### 測試 2：屬靈旅程分析（${model.name}）`)
  const question = '幫我回顧這半年的信仰成長'
  for (let run = 0; run < RUNS; run++) {
    // 模擬：模型呼叫 get_my_journey → 我們回假資料 → 看它怎麼寫
    // 讓模型自己發出工具呼叫（Gemini 需要它自己產生的那則訊息原樣送回）
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: question },
    ]
    const first = (await model.client.chat.completions.create({ model: model.name, messages, tools })).choices[0].message
    const call = first.tool_calls?.[0]
    if (!call) { out(`❌ 第 ${run + 1} 次：沒有呼叫工具`); continue }
    messages.push(first, { role: 'tool', tool_call_id: call.id, content: JSON.stringify(JOURNEY, null, 2) })
    const res = await model.client.chat.completions.create({ model: model.name, messages, tools })
    const text = res.choices[0].message.content ?? ''
    const q = checkQuotes(text)
    const ok = q.fake.length === 0 && q.badDates.length === 0 && q.quotes >= 2 && q.thirdPerson === 0
    out(`\n${ok ? '✅' : '❌'} 第 ${run + 1} 次：引用 ${q.quotes} 句，捏造 ${q.fake.length} 句，日期 ${q.dates} 個，錯誤日期 ${q.badDates.length} 個，用他/她稱呼使用者 ${q.thirdPerson} 次，附連結：${text.includes('example.com/profile') ? '有' : '沒有'}`)
    if (q.fake.length) out(`   捏造的引用：${q.fake.map(f => `「${f}」`).join('、')}`)
    if (q.badDates.length) out(`   不存在的日期：${q.badDates.join('、')}`)
    out('\n<details><summary>完整回覆</summary>\n\n' + text + '\n\n</details>')
  }
}

// ── 測試 3：考考我 ────────────────────────────────────────────────
async function testQuiz(model: typeof MODELS[number], note: string) {
  out(`\n### 測試 3：考考我（${model.name}）`)
  const prompt = buildQuizPrompt('2026-12-14', note, 'zh')
  for (let run = 0; run < RUNS; run++) {
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: `今天日期是 ${TODAY}。` },
      { role: 'user', content: prompt },
    ]
    const first = (await model.client.chat.completions.create({ model: model.name, messages })).choices[0].message.content ?? ''
    // 一次只問一題：不該出現第 2、3 題；不該先講答案
    const multiple = /第\s*[2二]\s*題|2\s*[.、．)]|Q2|問題\s*2/.test(first)
    // 「答案是 A、B 還是 C」是在問，「答案是 B。」才算洩漏
    const leaks = /(正確答案是[ \t]*[A-C]|答案是[ \t]*[A-C][。！!.]|答案[:：][ \t]*[A-C][。！!.\s])/.test(first)
    messages.push({ role: 'assistant', content: first }, { role: 'user', content: 'B' })
    const second = (await model.client.chat.completions.create({ model: model.name, messages })).choices[0].message.content ?? ''
    const explains = /第\s*\d+\s*節|\d+\s*節|12:\d+/.test(second)
    const nextQ = /第\s*[2二]\s*題|2\s*[.、．)]|問題\s*2/.test(second)
    // 混進簡體字（常見的幾個）
    const simplified = /[么这个们说时为对后来过还没请问题经]/.test(first + second)
    const ok = !multiple && !leaks && explains && nextQ && !simplified
    out(`\n${ok ? '✅' : '❌'} 第 ${run + 1} 次：第一則只有一題 ${!multiple ? '是' : '否'}｜沒洩漏答案 ${!leaks ? '是' : '否'}｜回答後有註明經節 ${explains ? '是' : '否'}｜接著問第 2 題 ${nextQ ? '是' : '否'}｜沒有簡體字 ${!simplified ? '是' : '否'}`)
    out('\n<details><summary>對話</summary>\n\n**AI：**\n' + first + '\n\n**我：** B\n\n**AI：**\n' + second + '\n\n</details>')
  }
}

// ── 執行 ─────────────────────────────────────────────────────────
const tools = await loadTools()
const note = await (await fetch('https://b11031371.github.io/my_bible_notes/2026-12-14/note_zh.md')).text()
out(`# MCP AI 行為測試\n\n今天設定為 ${TODAY}，每項跑 ${RUNS} 次。`)
const scores: string[] = []
for (const model of MODELS) {
  try {
    // ONLY=routing 只測選工具（改了說明文字時跑這個就夠）
    const r = await testRouting(model, tools)
    scores.push(`${model.name} 選工具 ${r.pass}/${r.total}`)
    if (process.env.ONLY === 'routing') continue
    await testJourney(model, tools)
    await testQuiz(model, note)
  } catch (err) {
    out(`\n⚠️ ${model.name} 執行失敗：${(err as Error).message}`)
  }
}
out(`\n## 總結\n${scores.join('\n')}`)
if (process.argv[2]) writeFileSync(process.argv[2], report)
