// 「近期更新公告」的內容。只放最近一兩次的重大版更，新的放最前面。
//
// 發布新公告：在陣列最前面加一筆，id 用新的值（例如 '2027-03-xxx'），舊的超過兩筆就刪掉。
// id 一變，首頁和個人頁公告圖示上的小紅點就會再對每個人出現一次（看過的紀錄存在各自的瀏覽器）。
type Lang = 'zh' | 'en'

export interface Announcement {
  id: string
  date: string // YYYY-MM-DD
  title: Record<Lang, string>
  items: Record<Lang, string[]>
  link?: { href: string; label: Record<Lang, string> }
}

export const ANNOUNCEMENTS: Announcement[] = [
  {
    id: '2026-12-ai-connect',
    date: '2026-12-17',
    title: { zh: '在 AI 裡使用 Sproutiv', en: 'Use Sproutiv in your AI app' },
    items: {
      zh: [
        '在 AI 裡問「今天讀哪裡？」，就能看到今天的經文重點和反思問題。',
        '請 AI 回顧你這半年的心得，看看信仰上的成長；也可以從選單點「考考我」。',
        '經過你同意後，AI 可以代你簽到、發表心得、按讚與留言，送出前都會先給你確認。',
        '到「設定 → 已連結的 AI 應用」可以隨時開關權限或中斷連結。',
        '留言改為每則最多 500 字。',
      ],
      en: [
        'Ask your AI "What\'s today\'s reading?" to get today\'s highlights and reflection questions.',
        'Ask it to look back on your reflections over the past months, or pick "Quiz me" from the menu.',
        'With your permission it can check in, post reflections, like and comment for you, and it shows you the text first.',
        'Turn permissions on or off, or disconnect, anytime in Settings → Connected AI apps.',
        'Comments are now limited to 500 characters.',
      ],
    },
    link: { href: '/settings/ai', label: { zh: '看怎麼連接', en: 'How to connect' } },
  },
  {
    id: '2026-10-sky',
    date: '2026-10-30',
    title: { zh: '首頁天空風景與心得下筆建議', en: 'Sky scenery and reflection prompts' },
    items: {
      zh: [
        '首頁天空依你所在地的日出日落變換早晨、中午、傍晚與夜晚。',
        '寫心得卡住時，心得框會給一句下筆建議，不喜歡可以換一個。',
        '簽到成功時會蓋下生命樹印章。',
        '讀筆記時，標題列會顯示閱讀進度。',
      ],
      en: [
        'The home sky follows sunrise and sunset where you are: morning, noon, dusk and night.',
        'Stuck on a reflection? The box offers a writing prompt, and you can swap it for another.',
        'A tree-of-life stamp appears when you check in.',
        'The title bar shows your reading progress in a note.',
      ],
    },
  },
]

export const LATEST_ANNOUNCEMENT_ID = ANNOUNCEMENTS[0]?.id ?? ''
// 看過最新公告的紀錄，存在 localStorage
export const ANNOUNCEMENT_SEEN_KEY = 'bible-updates-seen'
