const colors = [["旅行・風景", "#F6E1A8"], ["運動・現場", "#F5C7A1"], ["動漫・停格", "#F1C4CE"], ["音樂・電影", "#C3D8F4"], ["創作・手作", "#BDE0D1"], ["閱讀・日常", "#DEC9EE"]]
// ID 是舊共鳴紀錄的索引，增刪故事時不可重新編號。
const seeds = [
  ["seed0", "ys", 0, "今年的我特別喜歡旅行，獨旅的過程能在陌生的城市享受無名無姓的感覺，重新認識自己；和家人朋友一起旅行能把笑鬧的日常裝進記憶的行李箱，不趕行程，只收集沿途的陽光與荒唐。如果對生活感到疲憊，就去看看這個世界吧，世界很大，大到能裝下你所有不開心的。", "世界很大，大到能裝下你所有不開心的。"],
  ["seed3", "匿名", 2, "這集看了好多遍，台詞都快背起來了。明知道下一秒會發生什麼，重看還是會心動。", "明知道下一秒會發生什麼，重看還是會心動"],
  ["seed4", "momo", 1, "雨剛停就被我妹拉去操場，本來說好陪她走兩圈就回家。結果邊跑邊聊，跑了五圈還沒聊完。", "跑了五圈還沒聊完"],
  ["seed7", "路過的人", 5, "今天加班回家只想煮泡麵，打了顆蛋下去，居然是雙蛋黃！", "泡麵裡的雙蛋黃"],
  ["seed8", "K.", 3, "喜歡的樂團終於要來高雄了！朋友傳訊息來問我要不要去的時候，我也剛好在傳同一張海報給她。", "我們同時傳了同一張海報"],
].map(([id,author,kind,message,excerpt])=>({id,author,kind,message,excerpt}))

// 保留前一版的瀏覽器紀錄。遠端版本沿用相同的讀寫介面。
// list 回傳含 likes 的故事陣列，兩個寫入方法回傳是否持久保存。
const STAR_STORE = (() => {
  const key = 'still-moment.sky.v1'
  let data = {entries:[], likes:{}}
  try {
    const old = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(old?.entries) && old.likes) data = old
  } catch {}
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(data))
      return true
    } catch { return false }
  }
  function ownIndex(id) {
    if (seeds.some(s=>s.id===id)) return -1
    return data.entries.findIndex(s=>s.id===id)
  }
  return {
    mode:'local',
    async list() {
      return [...seeds, ...data.entries].map(star => ({...star, editable:ownIndex(star.id)>=0, likes:data.likes[star.id] || 0}))
    },
    async add(entry) {
      data.entries.push(entry)
      return save()
    },
    async changeKind(id,kind) {
      const index=ownIndex(id)
      if (index<0 || !Number.isInteger(kind) || !colors[kind]) return false
      data.entries[index].kind=kind
      return save()
    },
    async remove(id) {
      const index=ownIndex(id)
      if (index<0) return false
      data.entries.splice(index,1)
      delete data.likes[id]
      return save()
    },
    async star(id) {
      data.likes[id] = (data.likes[id] || 0) + 1
      return save()
    }
  }
})()
