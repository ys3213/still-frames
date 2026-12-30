const colors = [["旅行・風景", "#F6E1A8"], ["運動・現場", "#F5C7A1"], ["動漫・停格", "#F1C4CE"], ["音樂・電影", "#C3D8F4"], ["創作・手作", "#BDE0D1"], ["閱讀・日常", "#DEC9EE"]]
// ID 是舊共鳴紀錄的索引，增刪故事時不可重新編號。
const seeds = [
  ["seed0", "ys", 0, "今年的我特別喜歡旅行，獨旅的過程能在陌生的城市享受無名無姓的感覺，重新認識自己；和家人朋友一起旅行能把笑鬧的日常裝進記憶的行李箱，不趕行程，只收集沿途的陽光與荒唐。如果對生活感到疲憊，就去看看這個世界吧，世界很大，大到能裝下你所有不開心的。", "世界很大，大到能裝下你所有不開心的。"],
  ["seed3", "匿名", 2, "這集看了好多遍，台詞都快背起來了。明知道下一秒會發生什麼，重看還是會心動。", "明知道下一秒會發生什麼，重看還是會心動"],
  ["seed4", "momo", 1, "雨剛停就被我妹拉去操場，本來說好陪她走兩圈就回家。結果邊跑邊聊，跑了五圈還沒聊完。", "跑了五圈還沒聊完"],
  ["seed7", "路過的人", 5, "今天加班回家只想煮泡麵，打了顆蛋下去，居然是雙蛋黃！", "泡麵裡的雙蛋黃"],
  ["seed8", "K.", 3, "喜歡的樂團終於要來高雄了！朋友傳訊息來問我要不要去的時候，我也剛好在傳同一張海報給她。", "我們同時傳了同一張海報"],
].map(([id,author,kind,message,excerpt])=>({id,author,kind,message,excerpt}))

// 先顯示快取，再接收整個 stars 集合的更新。舊版私人留言不會自動上傳。
const STAR_STORE = (() => {
  const firebaseConfig = {
    apiKey: "AIzaSyD_-5oONyHFyvy_t8WYjpcjy4pRJi17w7g",
    authDomain: "still-frames-347a5.firebaseapp.com",
    projectId: "still-frames-347a5",
    storageBucket: "still-frames-347a5.firebasestorage.app",
    messagingSenderId: "94162427792",
    appId: "1:94162427792:web:688dcef35c981845f71d15",
    measurementId: "G-ZDGYM1233S"
  }
  const cacheKey='still-frames.stars.v2'
  const likedKey=cacheKey+'.lit.'
  const lit=new Set(), pending=new Set()
  let auth, authSDK, db, api, unsubscribe, connecting, currentUid=null, online=false
  let render=()=>{}
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)) } catch { return null }
  }
  function save(key,value) {
    try { localStorage.setItem(key,JSON.stringify(value)) } catch { /* 私密瀏覽仍可使用記憶體。 */ }
  }
  const old=load('still-moment.sky.v1')
  const legacy=Array.isArray(old?.entries) ? old.entries.filter(s=>
    s && typeof s.id==='string' && typeof s.message==='string' && colors[s.kind]
  ).map(s=>({id:'local:'+s.id,author:String(s.author||'匿名'),kind:s.kind,
    message:s.message,position:s.position,likes:old.likes?.[s.id]||0,local:true})) : []
  function normalize(id,data) {
    const {author,category,text,ownerUid,x,y,resonances}=data||{}
    const kind=Number.isInteger(category) ? category : colors.findIndex(c=>c[0]===category)
    if (!colors[kind] || typeof text!=='string' || !text.trim() || typeof author!=='string' ||
        typeof ownerUid!=='string' || !ownerUid || ![x,y].every(n=>Number.isFinite(n)&&n>=0&&n<=1)) return null
    return {id:'cloud:'+id,docId:id,ownerUid,author,kind,message:text,position:[x,y],
      likes:Number.isSafeInteger(resonances)&&resonances>=0 ? resonances : 0}
  }
  function decode(rows) {
    return Array.isArray(rows) ? rows.filter(r=>typeof r?.id==='string' && !r.id.includes('/'))
      .map(r=>normalize(r.id,r.data)).filter(Boolean) : []
  }
  let cloud=decode(load(cacheKey))
  function owned(star) {
    return !!currentUid && !!star?.docId && star.ownerUid===currentUid && auth?.currentUser?.uid===currentUid
  }
  function marked(id) {
    return lit.has(id) || load(likedKey+id)===true
  }
  function list() {
    const featured=seeds.map(s=>({...s,likes:old?.likes?.[s.id]||0}))
    return [...featured,...cloud,...legacy].map(star=>{
      const liked=marked(star.id)
      return {...star,editable:owned(star),liked:liked || pending.has(star.id),
        likes:star.likes+(!star.docId && liked ? 1 : 0)}
    })
  }
  function refresh() { render(list()) }
  function listen() {
    const query=api.query(api.collection(db,'stars'),api.orderBy('createdAt','asc'))
    unsubscribe=api.onSnapshot(query,{includeMetadataChanges:true},snapshot=>{
      online=!snapshot.metadata.fromCache
      // 不讓 SDK 啟動時的空快照、未確認的本機寫入覆蓋上次連線成功的資料。
      if (!online || snapshot.metadata.hasPendingWrites) return
      const rows=snapshot.docs.map(d=>({id:d.id,data:d.data()}))
      cloud=decode(rows)
      save(cacheKey,rows)
      refresh()
    },()=>{
      online=false
      unsubscribe=null
      refresh()
    })
  }
  async function connect() {
    if (!navigator.onLine || connecting) return
    connecting=true
    try {
      if (!db) {
        const base='https://www.gstatic.com/firebasejs/11.10.0/'
        const [appSDK,identity,firestore]=await Promise.all([
          import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')
        ])
        const app=appSDK.initializeApp(firebaseConfig)
        api=firestore
        authSDK=identity
        db=api.getFirestore(app)
        auth=authSDK.getAuth(app)
        authSDK.onAuthStateChanged(auth,user=>{
          currentUid=user?.uid||null
          refresh()
        })
      }
      // 公開讀取不必等登入。先等 Firebase 還原瀏覽器原有的身分，再決定是否建立新 UID。
      if (navigator.onLine && !unsubscribe) listen()
      await auth.authStateReady()
      if (!auth.currentUser) await authSDK.signInAnonymously(auth)
    } catch {
      // 即使匿名驗證暫時無法使用，仍可閱讀已取得的公開留言。
      refresh()
    } finally { connecting=false }
  }
  function requireCloud() {
    if (!navigator.onLine || !online || !currentUid || auth?.currentUser?.uid!==currentUid)
      throw new Error('尚未連上共享夜空，請稍後再試。')
  }
  function ownRef(id) {
    requireCloud()
    const star=cloud.find(s=>s.id===id)
    if (!owned(star)) throw new Error('這顆星已無法編輯。')
    return api.doc(db,'stars',star.docId)
  }
  function validText(text) {
    const clean=text.trim()
    if (!clean || Array.from(clean).length>300) throw new Error('請寫下 1 到 300 個字。')
    return clean
  }
  function category(kind) {
    if (!Number.isInteger(kind) || !colors[kind]) throw new Error('請選擇星色。')
    return colors[kind][0]
  }
  async function light(id) {
    const star=list().find(s=>s.id===id)
    if (!star || star.liked) return
    pending.add(id)
    refresh()
    try {
      if (star.docId) {
        requireCloud()
        await api.updateDoc(api.doc(db,'stars',star.docId),{resonances:api.increment(1)})
      }
      lit.add(id)
      save(likedKey+id,true)
    } finally {
      pending.delete(id)
      refresh()
    }
  }
  return {
    list,
    get mode() {return online && currentUid ? 'firestore' : 'cache'},
    subscribe(callback) {
      render=callback
      window.addEventListener('online',connect)
      window.addEventListener('offline',()=>{
        online=false
        unsubscribe?.()
        unsubscribe=null
      })
      window.addEventListener('storage',event=>{if (event.key?.startsWith(likedKey)) refresh()})
      connect()
    },
    async add({author,kind,message,position}) {
      requireCloud()
      const [x,y]=position
      const ref=api.doc(api.collection(db,'stars'))
      await api.setDoc(ref,{ownerUid:currentUid,author:author.trim()||'匿名',category:category(kind),
        text:validText(message),x,y,resonances:0,createdAt:api.serverTimestamp()})
      return 'cloud:'+ref.id
    },
    async edit(id,text) { const ref=ownRef(id); await api.updateDoc(ref,{text:validText(text)}) },
    async changeKind(id,kind) { const ref=ownRef(id); await api.updateDoc(ref,{category:category(kind)}) },
    async remove(id) { const ref=ownRef(id); await api.deleteDoc(ref) },
    star(id) {
      // 同一個瀏覽器同時開兩頁時，也只會送出一次 increment。
      return navigator.locks ? navigator.locks.request(likedKey+id,()=>light(id)) : light(id)
    }
  }
})()
