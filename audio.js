// 配樂由瀏覽器串流，星音與遊戲各走獨立的音量控制。首次手勢才啟動音訊。
const sound = (() => {
  let ctx, master, room, pulse, sky, starsIn, samples, effects, preparation
  let media, lowpass, musicGain, directFade, pauseTimer, fadeStarted=0
  let enabled=false, playing=false, sequence=null, playbackId=0
  let lastPage=-1, lastHover=-1, lastStroke=-1, lastStar=-2
  const hz=n=>440*2**((n-69)/12)
  const active=()=>enabled && ctx?.state==='running'
  function bus(output,level=1) {
    const node=ctx.createGain()
    node.gain.value=level
    node.connect(output)
    return node
  }
  function automate(param,level,duration,exponential=false) {
    const now=ctx.currentTime
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now)
    else {
      const current=param.value
      param.cancelScheduledValues(now)
      param.setValueAtTime(current,now)
    }
    if (exponential) param.exponentialRampToValueAtTime(level,now+duration)
    else param.linearRampToValueAtTime(level,now+duration)
  }
  const ramp=(node,level,duration)=>automate(node.gain,level,duration)

  function build() {
    const Audio=window.AudioContext || window.webkitAudioContext
    ctx=window.Tone?.getContext().rawContext || new Audio()
    const limit=ctx.createDynamicsCompressor()
    limit.threshold.value=-2
    limit.knee.value=0
    limit.ratio.value=20
    limit.attack.value=.003
    limit.release.value=.18
    limit.connect(ctx.destination)
    master=bus(limit,.78)
    room=bus(master)
    sky=bus(master)
    starsIn=bus(sky)
    // file: 下來源可能被瀏覽器視為不同源，直接播放可避免整條媒體軌靜音。
    if (media.src.startsWith('file:')) return
    try {
      const filter=ctx.createBiquadFilter()
      filter.type='lowpass'
      filter.frequency.value=20000
      filter.Q.value=-3
      const level=bus(limit,0)
      filter.connect(level)
      ctx.createMediaElementSource(media).connect(filter)
      lowpass=filter
      musicGain=level
    } catch {
      // 不支援媒體來源節點時，保留原生播放器與音量漸變。
    }
  }
  function volume(target,seconds) {
    if (musicGain) return ramp(musicGain,target,seconds)
    clearInterval(directFade)
    const from=media.volume, start=performance.now()
    directFade=setInterval(()=>{
      const progress=Math.min(1,(performance.now()-start)/(seconds*1000))
      try { media.volume=from+(target-from)*progress } catch { clearInterval(directFade) }
      if (progress===1) clearInterval(directFade)
    },25)
  }
  function focus(on) {
    if (lowpass) automate(lowpass.frequency,on ? 950 : 20000,.9,true)
    if (playing) volume(on ? .35 : .42,.9)
  }
  function startMusic() {
    // iOS 要求 resume 和 play 都直接由點擊觸發，不等待 CDN 或取樣。
    enable()
    const id=++playbackId
    clearTimeout(pauseTimer)
    clearInterval(directFade)
    playing=true
    buttons()
    if (!musicGain && media.paused) {
      try { media.volume=0 } catch { /* 部分 iOS 版本由系統控制音量 */ }
    }
    function started() {
      if (id!==playbackId) return
      if (lowpass) automate(lowpass.frequency,sequence ? 950 : 20000,.9,true)
      volume(sequence ? .35 : .42,1.2)
    }
    function failed() {
      if (id!==playbackId) return
      playing=false
      buttons()
      $('#music').textContent='♫　重新播放夜空配樂'
    }
    try { Promise.resolve(media.play()).then(started,failed) } catch { failed() }
  }
  function pauseMusic() {
    if (!playing) return
    playing=false
    const id=++playbackId
    fadeStarted=performance.now()
    volume(0,.8)
    pauseTimer=setTimeout(()=>{
      if (id!==playbackId) return
      clearInterval(directFade)
      media.pause()
    },800)
    buttons()
  }

  // 全部星星共用同一組效果器。乾聲不等待殘響建立，也不通過配樂的低通。
  async function createEffects(T) {
    if (T.getContext().rawContext!==ctx) T.setContext(new T.Context({context:ctx,lookAhead:.03}))
    const chorus=new T.Chorus(1.2,2.8,.3).start()
    chorus.wet.value=.24
    const echo=new T.PingPongDelay('8n.',.28)
    echo.wet.value=1
    const shift=new T.PitchShift({pitch:12,windowSize:.08})
    const halo=new T.Reverb({decay:4.2,wet:1})
    const space=new T.Reverb({decay:2.8,wet:1})
    const breeze=new T.AutoFilter({frequency:.64,baseFrequency:560,octaves:2.1,
      filter:{type:'bandpass',Q:1.4}}).start()
    await Promise.all([space.ready,halo.ready])
    const pan=ctx.createStereoPanner()
    const wind=ctx.createGain()
    T.connect(wind,breeze)
    breeze.connect(starsIn)
    T.connect(pan,chorus)
    chorus.connect(sky)
    chorus.chain(new T.Filter(3100,'lowpass'),echo,new T.Gain(.23),sky)
    chorus.chain(shift,new T.Filter(6600,'lowpass'),halo,new T.Volume(-15),sky)
    chorus.chain(space,new T.Gain(.3),sky)
    starsIn.disconnect()
    starsIn.connect(pan)
    return {pan,wind}
  }
  // 僅遊戲的封網與過關和弦使用 Salamander，配樂不經取樣解碼。
  const keys=['C3','Ds3','Fs3','A3','C4','Ds4','Fs4','A4','C5','Ds5']
  async function load() {
    if (!window.Tone) await loadScript($('#tone-source').content.querySelector('script').src)
    const T=window.Tone
    effects=await createEffects(T)
    const bank=await Promise.all(keys.map(key=>
      T.ToneAudioBuffer.load('https://tonejs.github.io/audio/salamander/'+key+'.mp3')))
    if (bank.every(b=>b?.duration>0)) samples=bank
  }
  function prepare() {
    if (!navigator.onLine || preparation) return
    preparation=load().catch(()=>{if (!window.Tone) preparation=null})
  }
  function buttons() {
    $('#audio').setAttribute('aria-pressed',enabled)
    $('#audio').setAttribute('aria-label',enabled?'關閉聲音':'開啟聲音')
    $('#audio span').textContent=enabled?'靜音':'開啟聲音'
    $('#music').setAttribute('aria-pressed',playing)
    $('#music').textContent=playing?'Ⅱ　暫停夜空配樂':'♫　開啟夜空配樂'
    $('#melody').textContent=sequence?'停止星座旋律':(enabled?'':'開啟聲音並')+'播放這組星座的旋律'
  }
  function enable() {
    enabled=true
    try {
      if (!ctx) build()
      ctx.resume().catch(()=>{})
      ramp(master,.78,.035)
      ramp(sky,1,.07)
      prepare()
    } catch { /* 沒有 Web Audio 時仍由原生播放器播放 MP3。 */ }
    buttons()
  }
  function init(button) {
    media=new Audio()
    media.loop=true
    media.preload='metadata'
    media.src='./audio/bgm.mp3'
    button.onclick=()=>{
      if (!enabled) return enable()
      enabled=false
      quiet()
      if (master) ramp(master,0,.06)
    }
    $('#music').onclick=()=>playing ? quiet() : startMusic()
    const fadeSong=e=>{if (e.target.closest('a')) quiet()}
    $('#playlist').onclick=fadeSong
    $('#playlist').onauxclick=fadeSong
    window.addEventListener('online',()=>{if (active()) prepare()})
    document.addEventListener('visibilitychange',()=>{
      if (document.hidden) quiet()
      else if (!playing && !media.paused && performance.now()-fadeStarted>=800) media.pause()
    })
    window.addEventListener('pagehide',()=>{quiet(); media.pause()})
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
      const index=Math.max(0,Math.min(samples.length-1,Math.round((n-48)/3)))
      const src=ctx.createBufferSource(), env=ctx.createGain()
      src.buffer=samples[index]
      src.playbackRate.value=2**((n-48-index*3)/12)
      env.gain.setValueAtTime(0,t)
      env.gain.linearRampToValueAtTime(level*6.5,t+.007)
      env.gain.setTargetAtTime(0,t+length,length<.3?.025:.08)
      src.connect(env).connect(out)
      if (!out.sources) out.sources=new Set()
      out.sources.add(src)
      src.onended=()=>out.sources.delete(src)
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

  // 短音使用衰減很快的非整數倍泛音或掃頻，不為錄音另配固定音高的和弦。
  const textures=['glass','dust','drop','wash','dust','breeze']
  let pink
  function brush(out,time,duration,volume,frequency,attack) {
    if (!pink) {
      // 只建立一段短粉紅噪音，每次觸發另開有明確終點的播放節點。
      pink=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*2),ctx.sampleRate)
      const data=pink.getChannelData(0)
      let a=0,b=0,c=0
      for (let i=0;i<data.length;i++) {
        const x=Math.random()*2-1
        a=.99765*a+x*.099046
        b=.963*b+x*.296516
        c=.57*c+x*1.05269
        data[i]=(a+b+c+x*.1848)*.16
      }
    }
    const src=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), env=ctx.createGain()
    src.buffer=pink
    filter.type='bandpass'
    filter.Q.value=.87
    filter.frequency.setValueAtTime(frequency*.53,time)
    filter.frequency.exponentialRampToValueAtTime(frequency,time+attack)
    filter.frequency.exponentialRampToValueAtTime(frequency*.62,time+duration)
    env.gain.setValueAtTime(0,time)
    env.gain.linearRampToValueAtTime(volume,time+attack)
    env.gain.exponentialRampToValueAtTime(.00001,time+duration)
    src.connect(filter).connect(env).connect(out)
    src.start(time,0,duration)
  }
  function texture(story,preview=false,order=null) {
    if (!active()) return
    const t=ctx.currentTime+.012
    const type=textures[story.kind]
    let hash=17
    for (const ch of story.id) hash=(hash*31+ch.codePointAt(0))>>>0
    const color=.92+(hash%17)*.01
    const side=order===null ? (hash%2 ? 1 : -1) : (order%2 ? 1 : -1)
    if (effects) {
      const pan=effects.pan.pan
      automate(pan,side*(preview ? .29 : .57),.085)
      pan.linearRampToValueAtTime(-side*.33,t+(preview ? .24 : 1.15))
    }
    ramp(sky,1,.035)
    if (preview) {
      if (type==='breeze' || type==='wash') brush(starsIn,t,.19,.06,2300,.042)
      else brush(starsIn,t,.085,.042,4600,.009)
      return
    }
    if (type==='glass') {
      for (const [offset,f] of [[0,1885],[.13,2652],[.34,2217],[.55,3432]]) {
        for (const [ratio,amp] of [[1,.012],[1.637,.005],[2.713,.002]]) {
          const pitch=f*color*ratio
          voice(starsIn,pitch,amp,t+offset,.56/ratio,'sine',.006,pitch*.978)
        }
      }
    } else if (type==='breeze') {
      brush(effects?.wind || starsIn,t,1.23,.41,2250*color,.39)
    } else if (type==='dust') {
      const freqs=[3880,5100,3120,5790,4410,3650,4900,3320,5200]
      freqs.forEach((f,i)=>{
        const at=t+i*.042+i*i*.005
        brush(starsIn,at,.084,.078,f*color,.009)
        voice(starsIn,f*color,.005,at,.054,'sine',.005,f*.79)
      })
    } else if (type==='drop') {
      for (const [offset,f,amp] of [[0,426,.069],[.19,618,.033]]) {
        voice(starsIn,f*color,amp,t+offset,.18,'sine',.006,f*1.86)
        voice(starsIn,f*2.69,.015,t+offset,.076,'sine',.003,f*2.12)
        brush(starsIn,t+offset,.063,.055,1420,.007)
      }
    } else {
      brush(starsIn,t,1.73,.14,690*color,.57)
      brush(starsIn,t+.17,1.36,.081,1340*color,.45)
    }
  }
  function star(story,preview=false) {
    if (!active() || sequence) return
    const now=ctx.currentTime
    if (preview && (now-lastHover<.26 || now-lastStar<1.15)) return
    if (!preview && now-lastStar<.10) return
    lastHover=now
    if (!preview) lastStar=now
    texture(story,preview)
  }
  function stopSequence() {
    if (!sequence) return
    const previous=sequence
    sequence=null
    clearTimeout(previous.timer)
    previous.highlight(-1)
    focus(false)
    buttons()
  }
  function playSequence(list,highlight) {
    if (sequence) return stopSequence()
    if (list.length<3 || list.length>5) return
    enable()
    const current=sequence={highlight,timer:null}
    focus(true)
    buttons()
    let index=0
    function next() {
      if (sequence!==current) return
      if (index===list.length) return stopSequence()
      highlight(index)
      texture(list[index],false,index)
      index++
      current.timer=setTimeout(next,1700)
    }
    current.timer=setTimeout(next,playing ? 900 : 100)
  }
  function stopPulse() {
    if (!pulse) return
    const old=pulse
    pulse=null
    ramp(old,0,.012)
    setTimeout(()=>old.disconnect(),70)
  }
  function quiet() {
    pauseMusic()
    stopSequence()
    stopPulse()
    if (sky) ramp(sky,0,.1)
    buttons()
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
  return {init,page,pencil,whistle,star,playSequence,stopSequence,heartbeat,stopPulse,impact,quiet,
    wood,drop:()=>thump(134,.31,.39),receive}
})()
