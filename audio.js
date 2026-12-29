// 音效預設關閉。第一次點擊時先在原生音訊環境發聲，取樣到齊再換琴。
const sound = (() => {
  let ctx, master, room, backing, stars, pulse, enabled=false
  let musicTimer, nextBar, bar, lastPage=-1, lastHover=-1, lastStroke=-1
  let sequence, onLight, cursor=0, nextPhrase=0, clock
  let samples, loading, reverb
  const beat = 60/70
  let duckTimer, lastStar=-1
  const hz = n => 440 * 2 ** ((n-69)/12)
  const active = () => enabled && ctx?.state === 'running'
  function bus(output,level=1) {
    const node=ctx.createGain()
    node.gain.value=level
    node.connect(output)
    return node
  }
  function retire(node,fade=.045) {
    if (!node) return
    const now=ctx.currentTime
    node.gain.cancelScheduledValues(now)
    node.gain.setValueAtTime(node.gain.value,now)
    node.gain.linearRampToValueAtTime(0,now+fade)
    setTimeout(()=>node.disconnect(),fade*1000+60)
  }
  function build() {
    const Audio=window.AudioContext || window.webkitAudioContext
    ctx=new Audio()
    const limiter=ctx.createDynamicsCompressor()
    limiter.threshold.value=-16
    limiter.ratio.value=4
    limiter.attack.value=.005
    limiter.release.value=.22
    limiter.connect(ctx.destination)
    master=bus(limiter,.78)
    room=bus(master)
    stars=bus(room)
    // 不依賴 CDN 的早期反射，真琴殘響接通後保留少量立體聲寬度。
    for (const [pan,time] of [[-.7,.117],[.7,.183]]) {
      const delay=ctx.createDelay(), side=ctx.createStereoPanner()
      delay.delayTime.value=time
      side.pan.value=pan
      room.connect(delay).connect(side).connect(bus(master,.072))
    }
  }

  // Salamander Grand Piano by Alexander Holm, CC BY 3.0, Tonejs/audio。
  // 所有音高距離最近的採樣鍵不超過一個半音（低音區另作八度延伸）。
  const keys=['C3','Ds3','Fs3','A3','C4','Ds4','Fs4','A4','C5','Ds5','Fs5','A5','C6']
  async function loadPiano() {
    if (loading || samples) return
    const status=$('#music').dataset
    status.instrument='keyboard'
    if (!navigator.onLine) return
    loading=true
    try {
      if (!window.Tone) await loadScript($('#tone-source').content.querySelector('script').src)
      const T=window.Tone
      if (!reverb) {
        T.setContext(new T.Context({context:ctx,lookAhead:0}))
        const hall=new T.Reverb({decay:2.25,preDelay:.024,wet:1})
        await hall.ready
        T.connect(room,hall)
        hall.connect(bus(master,.18))
        reverb=hall
      }
      const bank=await Promise.all(keys.map(key=>
        T.ToneAudioBuffer.load('https://tonejs.github.io/audio/salamander/'+key+'.mp3')))
      if (bank.every(b=>b?.duration>0)) {
        samples=bank
        status.instrument='salamander'
      }
    } catch {
      // CDN 或任一採樣失敗時整組使用同一套鍵盤音色，避免缺音。
    } finally {
      loading=false
    }
  }
  function buttons() {
    const on=active()
    $('#audio').setAttribute('aria-pressed',on)
    $('#audio').setAttribute('aria-label',on?'關閉聲音':'開啟聲音')
    $('#audio span').textContent=on?'靜音':'開啟聲音'
    $('#music').setAttribute('aria-pressed',!!backing)
    $('#music').textContent=backing?'Ⅱ　暫停夜空配樂':'♫　開啟夜空配樂'
    $('#melody').textContent=sequence?'停止星座旋律':(on?'':'開啟聲音並')+'播放這組星座的旋律'
  }
  async function enable() {
    try {
      if (!ctx) build()
      await ctx.resume()
      enabled=true
      master.gain.setTargetAtTime(.78,ctx.currentTime,.012)
      buttons()
      loadPiano()
      return active()
    } catch {
      $('#audio span').textContent='無法開啟聲音'
      return false
    }
  }
  // 將配樂和星音分開控制，降音量時不打斷小節與節拍。
  function musicLevel(level) {
    if (!backing) return
    const gain=backing.gain, now=ctx.currentTime
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now)
    else gain.cancelScheduledValues(now)
    gain.setTargetAtTime(level,now,level===1?.23:.035)
  }
  function duck(seconds) {
    clearTimeout(duckTimer)
    musicLevel(10**(-6/20))
    if (seconds) duckTimer=setTimeout(()=>musicLevel(1),seconds*1000)
  }
  function stopMusic(fade) {
    clearTimeout(duckTimer)
    clearInterval(musicTimer)
    retire(backing,fade)
    backing=null
    buttons()
  }
  function stopSequence() {
    if (!sequence) return
    cancelAnimationFrame(clock)
    sequence=null
    onLight(-1)
    musicLevel(1)
    retire(stars)
    stars=bus(room)
    buttons()
  }
  function stopPulse() {
    retire(pulse,.012)
    pulse=null
  }
  function quiet(fade=.07) {
    stopSequence()
    stopMusic(fade)
    stopPulse()
  }
  function init(button) {
    button.onclick=()=>{
      if (!active()) return enable()
      enabled=false
      quiet()
      retire(stars)
      stars=bus(room)
      master.gain.setTargetAtTime(0,ctx.currentTime,.008)
      buttons()
    }
    $('#music').onclick=async()=>{
      if (backing) return stopMusic(.5)
      if (!await enable()) return
      stopSequence()
      if (backing) return
      backing=bus(room)
      bar=0
      nextBar=ctx.currentTime+.055
      schedule()
      musicTimer=setInterval(schedule,100)
      buttons()
    }
    const fadeSong=e=>{ if (e.target.closest('a')) quiet(.65) }
    $('#playlist').onclick=fadeSong
    $('#playlist').onauxclick=fadeSong
    window.addEventListener('online',()=>{if (active()) loadPiano()})
    document.addEventListener('visibilitychange',()=>{ if (document.hidden) quiet(.45) })
    buttons()
  }

  // 每個聲音都有自己的包絡與結束時間，紙張與筆觸也只在輸入時發聲。
  function voice(out,f,volume,t,duration,type='sine',attack=.009,finish=f) {
    const osc=ctx.createOscillator(), env=ctx.createGain()
    osc.type=type
    osc.frequency.setValueAtTime(f,t)
    if (finish!==f) osc.frequency.exponentialRampToValueAtTime(finish,t+duration*.44)
    env.gain.setValueAtTime(0,t)
    env.gain.linearRampToValueAtTime(volume,t+attack)
    env.gain.exponentialRampToValueAtTime(.00001,t+duration)
    osc.connect(env).connect(out)
    osc.start(t)
    osc.stop(t+duration+.012)
  }
  function piano(out,n,t,level,length=1.4) {
    if (samples) {
      const index=Math.max(0,Math.min(12,Math.round((n-48)/3)))
      const src=ctx.createBufferSource(), env=ctx.createGain()
      src.buffer=samples[index]
      src.playbackRate.value=2**((n-48-index*3)/12)
      env.gain.setValueAtTime(0,t)
      env.gain.linearRampToValueAtTime(level*6.5,t+.007)
      env.gain.setTargetAtTime(0,t+length,length<.3?.025:.08)
      src.connect(env).connect(out)
      src.start(t)
      src.stop(t+length+.65)
      return
    }
    const f=hz(n), filter=ctx.createBiquadFilter()
    filter.frequency.setValueAtTime(f*3+800,t)
    filter.frequency.exponentialRampToValueAtTime(f*1.5+220,t+.24)
    filter.Q.value=.38
    // 備援鍵盤也要照指定的放鍵時間收音。
    const tail=bus(out)
    tail.gain.setTargetAtTime(0,t+length,.045)
    out=tail
    filter.connect(out)
    voice(filter,f,level,t,length+1.8,'triangle',.012)
    voice(out,f*1.001,level*.51,t+.004,length+1.6)
    voice(out,f*2.002,level*.22,t,length+.2)
    voice(out,f*3.007,level*.08,t,.38)
  }

  // MIDI 60 是 C4。取樣鍵只決定音色，實際演奏的音高由下列五聲音階決定。
  const scale=[60,62,64,67,69,72,74,76,79,81]
  const chords=[
    [36,43,50,52], // Cadd9
    [45,52,55,60], // Am7
    [43,50,52,57], // G6sus2
    [36,43,45,52]  // C6/9
  ]
  // 右手每一組為 [拍點, 五聲音階索引]。四小節一段，第三段升到 A5。
  const score=[
    [[.5,3],[1,5],[1.75,4],[2,7],[3.5,6]],
    [[0,5],[1.5,4],[2,3],[2.5,2],[3,4]],
    [[0,3],[1,6],[1.5,7],[2.5,6],[3,4]],
    [[0,3],[1,2],[2,0],[3.5,1]],
    [[0,3],[.5,5],[1.25,4],[1.5,7],[3,8]],
    [[0,7],[1,5],[1.5,4],[2.5,3],[3,2]],
    [[0,1],[.75,3],[1,4],[2,6],[3.5,5]],
    [[0,3],[1.5,2],[2,0]],
    [[0,4],[.5,6],[1,8],[2.5,7],[3,6]],
    [[0,5],[1,7],[1.5,8],[2.5,9],[3.5,8]],
    [[0,7],[1.5,6],[2,4],[2.5,3],[3,6]],
    [[0,5],[1,4],[1.5,3],[2,2],[3.5,3]],
    [[0,5],[1,3],[1.75,4],[2,7],[3.5,6]],
    [[0,5],[1,4],[2,3],[2.5,2],[3,4]],
    [[0,3],[.75,4],[1,6],[2,3],[3,1]],
    [[0,2],[.5,3],[1,5]]
  ]
  const dynamics=[.88,.81,.98,.74,.94,.86,1,.74,1.06,1.14,1.02,.92,.95,.85,.76,.69]
  function schedule() {
    if (!active() || !backing) return
    if (nextBar<ctx.currentTime-.15) nextBar=ctx.currentTime+.04
    if (nextBar>ctx.currentTime+.25) return
    const left=chords[bar%4], right=score[bar], force=dynamics[bar]
    const pattern=bar===15?[0,1,2,3]:bar%2?[0,1,2,3,2,1,2]:[0,1,2,1,3,2,1,2]
    pattern.forEach((v,i)=>{
      const time=nextBar+i*.5*beat+(i%2?.014:0)
      piano(backing,left[v],time,force*[.056,.024,.032,.026,.04,.028,.027,.021][i],i===0?1.85:.36)
    })
    right.forEach(([at,n],i)=>{
      const hold=(right[i+1]?.[0]??4)-at
      const accent=i===0?1.06:at%1?.84:1
      piano(backing,scale[n],nextBar+at*beat+.016,force*.079*accent,hold*beat-.075)
    })
    bar=(bar+1)%score.length
    nextBar+=beat*4
  }

  // 和主旋律共用音階。相連的兩音至少隔一個音階位置。
  const themes=[
    [0,3,5,8],[8,5,3,0],[2,7,4,8],[2,5,3,7],
    [1,4,2,5],[5,7,9],[9,7,4,2],[7,5,2],
    [3,8,5,9],[0,4,2,6],[3,5,7],[1,3,6,8]
  ]
  const shapes=[[0,2,5,7],[0,4,1,5],[2,5,0,3],[1,6,2,7],[0,3,5,2],[7,5,2,0]]
  function signature(star) {
    let hash=17
    for (const ch of star.message+star.author) hash=(hash*31+ch.codePointAt(0))>>>0
    return hash
  }
  function motif(star) {
    const seed=/^seed(\d+)$/.exec(star.id)
    if (seed && themes[+seed[1]]) return themes[+seed[1]].map(i=>scale[i])
    const hash=signature(star)
    const shift=hash%3
    return shapes[star.kind].slice(0,3+((hash>>>5)%2)).map(i=>scale[shift+i])
  }
  function phrase(star,t,preview=false) {
    const notes=motif(star)
    if (preview) {
      piano(stars,notes[0],t,.027,.19)
      return
    }
    const hash=signature(star)
    let at=t
    notes.forEach((n,i)=>{
      const gap=.19+((hash>>>(i*7))%41)/1000
      piano(stars,n,at,.069-i*.005,i===notes.length-1?.65:gap-.065)
      at+=gap
    })
  }
  function star(story,preview=false) {
    if (!active() || sequence) return
    const now=ctx.currentTime
    if (preview && (now-lastHover<.28 || now-lastStar<1.32)) return
    lastHover=now
    if (!preview) {
      // 新點擊接手上一句尚未播放的音，連點時也只保留一條旋律。
      retire(stars,.04)
      stars=bus(room)
      duck(1.35)
      lastStar=now
    }
    phrase(story,now+.05,preview)
  }
  async function playSequence(list,highlight) {
    if (sequence) return stopSequence()
    if (list.length<3 || list.length>5 || !await enable() || sequence) return
    retire(stars)
    stars=bus(room)
    duck()
    sequence=list
    onLight=highlight
    cursor=0
    nextPhrase=ctx.currentTime+.06
    buttons()
    function tick() {
      if (!sequence) return
      if (!active()) return stopSequence()
      if (ctx.currentTime+.016>=nextPhrase) {
        if (cursor===list.length) return stopSequence()
        const t=Math.max(nextPhrase,ctx.currentTime)
        piano(stars,chords[cursor%4][0],t,.035,1.24)
        phrase(list[cursor],t)
        onLight(cursor++)
        nextPhrase=t+beat*2
      }
      clock=requestAnimationFrame(tick)
    }
    tick()
  }
  function page() {
    if (!active() || ctx.currentTime-lastPage<.45) return
    lastPage=ctx.currentTime
    for (let i=0;i<17;i++) {
      const t=i/17
      voice(master,360+Math.random()*970,.009*Math.sin(t*Math.PI),lastPage+t*.118,.041,'triangle',.003,290+Math.random()*430)
    }
  }
  function pencil(speed) {
    if (!active() || ctx.currentTime-lastStroke<.021) return
    lastStroke=ctx.currentTime
    const force=Math.min(1,speed*9)
    for (let i=0;i<5;i++) voice(master,750+Math.random()*860,.002+force*.005,lastStroke+i*.003,.022,'triangle',.002,520+force*210)
  }
  function thump(pitch,level,duration) {
    if (!active()) return
    voice(master,pitch,level,ctx.currentTime,duration,'sine',.005,pitch*.31)
    voice(master,pitch*2.21,level*.28,ctx.currentTime,.105,'triangle',.004,pitch*.87)
  }
  function whistle() {
    if (!active()) return
    ;[60,64,67,76].forEach((n,i)=>piano(room,n,ctx.currentTime+i*.043,.068,1.3))
  }
  function wood() {
    if (!active()) return
    thump(442,.12,.108)
    voice(master,832,.036,ctx.currentTime,.066,'sine',.002,619)
  }
  function receive(streak) {
    if (!active()) return
    thump(176+streak*12,.29,.31)
    const note=[55,57,60,62,64,67][Math.min(streak,6)-1]
    voice(master,hz(note),.058,ctx.currentTime+.025,.3)
  }
  function heartbeat() {
    if (!active()) return
    stopPulse()
    pulse=bus(master)
    for (const delay of [0,.68,1.22,1.68,2.08,2.46,2.82]) {
      const t=ctx.currentTime+delay
      voice(pulse,94,.135,t,.23,'sine',.014,48)
      voice(pulse,76,.073,t+.125,.16,'sine',.011,43)
    }
  }
  function impact() {
    if (!active()) return
    thump(185,.48,.56)
    ;[48,55,64,67,72].forEach((n,i)=>piano(room,n,ctx.currentTime+.08+i*.024,.077,2.6))
  }
  return {init,page,pencil,whistle,star,playSequence,stopSequence,heartbeat,stopPulse,impact,quiet,motif,
    wood,drop:()=>thump(134,.31,.39),receive}
})()
