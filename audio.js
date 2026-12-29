// 音效預設關閉。背景樂、星座和點星共用 AudioContext 的秒數與同一套取樣。
const sound = (() => {
  let ctx, master, room, stars, pulse, compressor, enabled=false
  let samples, loading, reverb, limiter, waiting=false
  let lastPage=-1, lastHover=-1, lastStroke=-1, lastStar=-2
  let track, fadeUntil=0, musicTimer, duckTimer, sequence, playing=false, resumeBeat=0, revision=0
  const beat=60/74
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
    for (const source of node.sources||[]) source.stop(now+fade)
    setTimeout(()=>node.disconnect(),fade*1000+60)
  }
  function build() {
    const Audio=window.AudioContext || window.webkitAudioContext
    ctx=new Audio()
    compressor=ctx.createDynamicsCompressor()
    compressor.threshold.value=-16
    compressor.ratio.value=4
    compressor.attack.value=.005
    compressor.release.value=.22
    compressor.connect(ctx.destination)
    master=bus(compressor,.78)
    room=bus(master)
    stars=bus(room)
  }
  // Salamander Grand Piano by Alexander Holm, CC BY 3.0, Tonejs/audio。
  const keys=['C3','Ds3','Fs3','A3','C4','Ds4','Fs4','A4','C5','Ds5','Fs5','A5','C6']
  async function loadPiano() {
    const status=$('#music').dataset
    status.instrument='keyboard'
    if (!navigator.onLine) return
    try {
      if (!window.Tone) await loadScript($('#tone-source').content.querySelector('script').src)
      const T=window.Tone
      if (!reverb) {
        T.setContext(new T.Context({context:ctx,lookAhead:0}))
        const hall=new T.Reverb({decay:2.45,preDelay:.024,wet:.25})
        await hall.ready
        limiter=new T.Limiter(-2)
        limiter.connect(ctx.destination)
        compressor.disconnect()
        T.connect(compressor,limiter)
        // 串接一次乾濕混合，不保留額外的直通與延遲支路。
        hall.connect(master)
        room.disconnect()
        T.connect(room,hall)
        reverb=hall
      }
      const bank=await Promise.all(keys.map(key=>
        T.ToneAudioBuffer.load('https://tonejs.github.io/audio/salamander/'+key+'.mp3')))
      if (bank.every(b=>b?.duration>0)) {
        // 慢速連線可能已進入備援模式。換琴前先收掉舊音，再從同一進度起奏。
        const previous=track
        if (previous) stopTrack(.045)
        resetStars()
        samples=bank
        status.instrument='salamander'
        if (previous && active()) startTrack(previous.rows,position(previous),.06)
      }
    } catch {
      // 任一取樣失敗時整組使用同一套鍵盤音色，避免缺音。
    }
  }
  function prepare() {
    if (samples) return
    if (!loading) {
      waiting=true
      loading=loadPiano().finally(()=>{waiting=false; loading=null})
    }
    return Promise.race([loading,new Promise(resolve=>setTimeout(()=>{
      waiting=false
      resolve()
    },5000))])
  }
  function buttons() {
    const on=active()
    $('#audio').setAttribute('aria-pressed',on)
    $('#audio').setAttribute('aria-label',on?'關閉聲音':'開啟聲音')
    $('#audio span').textContent=on?'靜音':'開啟聲音'
    $('#music').setAttribute('aria-pressed',playing)
    $('#music').textContent=playing?'Ⅱ　暫停夜空配樂':'♫　開啟夜空配樂'
    $('#melody').textContent=sequence?'停止星座旋律':(on?'':'開啟聲音並')+'播放這組星座的旋律'
  }
  async function enable() {
    try {
      if (!ctx) build()
      enabled=true
      const resumed=ctx.resume()
      master.gain.setTargetAtTime(.78,ctx.currentTime,.012)
      buttons()
      await Promise.all([resumed,prepare()])
      buttons()
      return active()
    } catch {
      $('#audio span').textContent='無法開啟聲音'
      return false
    }
  }
  function musicLevel(level) {
    if (!track || sequence) return
    const gain=track.output.gain, now=ctx.currentTime
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now)
    else gain.cancelScheduledValues(now)
    gain.setTargetAtTime(level,now,level===1 ? .23 : .035)
  }
  function duck(seconds) {
    clearTimeout(duckTimer)
    musicLevel(10**(-6/20))
    duckTimer=setTimeout(()=>musicLevel(1),seconds*1000)
  }
  function resetStars() {
    retire(stars,.035)
    stars=bus(room)
  }
  function stopPulse() {
    retire(pulse,.012)
    pulse=null
  }
  function quiet(fade=.07) {
    revision++
    playing=false
    resumeBeat=0
    stopTrack(fade)
    sequence?.highlight(-1)
    sequence=null
    if (ctx) resetStars()
    stopPulse()
    buttons()
  }
  function init(button) {
    button.onclick=()=>{
      if (!enabled) return enable()
      enabled=false
      quiet()
      master.gain.setTargetAtTime(0,ctx.currentTime,.008)
      buttons()
    }
    $('#music').onclick=()=>{
      if (playing) return quiet(.5)
      if (sequence) stopSequence()
      playing=true
      begin(score,resumeBeat,.08)
    }
    const fadeSong=e=>{ if (e.target.closest('a')) quiet(.65) }
    $('#playlist').onclick=fadeSong
    $('#playlist').onauxclick=fadeSong
    window.addEventListener('online',()=>{if (active()) prepare()})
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

  // MIDI 音名以 C4=60 為準。和弦音由根音開始排列，轉位只改變左手低音。
  const chords={
    Fmaj7:[5,9,0,4], G6:[7,11,2,4], Em7:[4,7,11,2], Am7:[9,0,4,7],
    Dm7:[2,5,9,0], Dm9:[2,5,9,0,4], G7sus4:[7,0,2,5], Gsus4:[7,0,2],
    G:[7,11,2], Cmaj7:[0,4,7,11], 'Cadd9/E':[0,4,7,2],
    'G/B':[7,11,2], 'Em/G':[4,7,11], 'C/E':[0,4,7]
  }
  const inversions={'Cadd9/E':4,'G/B':11,'Em/G':7,'C/E':4}
  // 每列為 [和弦, 右手樂句, 第三拍換入的和弦]。
  // 樂句各音為 [起拍, 音高, 時值, 力度, 可選的下方和聲]，拍點從 0 起算。
  const score=[
    // A　兩次呼應的下行主題，第四小節留一拍換氣。
    ['Fmaj7',[[0,76,1.35,.62],[1.5,72,.45,.53],[2,69,.9,.56],[3,72,.72,.51]]],
    ['G6',[[0,74,1.3,.61],[1.5,71,.4,.53],[2,67,.5,.55],[2.5,69,.44,.49],[3,71,.7,.53]]],
    ['Em7',[[0,67,.88,.55],[1,71,.87,.59],[2,76,.82,.65],[3,74,.42,.56],[3.5,71,.39,.51]]],
    ['Am7',[[0,72,.92,.61],[2,69,.82,.55],[3,71,.44,.49],[3.5,72,.41,.53]]],
    ['Dm7',[[0,74,.9,.63],[1,77,.85,.67],[2,74,.46,.59],[2.5,76,.37,.53],[3,74,.4,.56],[3.5,72,.4,.5]]],
    ['G7sus4',[[0,72,1.79,.6],[2,71,.96,.56],[3,67,.62,.51]],'G'],
    ['Cmaj7',[[0,76,1.25,.62],[1.5,74,.44,.51],[2,72,1.15,.57],[3.5,67,.4,.48]]],
    ['Cadd9/E',[[0,67,.72,.53],[1.5,69,.42,.51],[2,72,.85,.57],[3,74,.77,.59]]],
    // B　延長高音，稀疏加入三度與六度。第十三至十五小節走向 A5。
    ['Fmaj7',[[0,76,1.77,.67,72],[2,77,.87,.64],[3,76,.45,.59],[3.5,72,.4,.55]]],
    ['G6',[[0,74,.89,.65],[1,76,.77,.61],[2,79,1.65,.71,71]]],
    ['Em7',[[0,79,1.37,.67],[1.5,76,.42,.56],[2,74,.85,.61,71],[3,71,.7,.54]]],
    ['Am7',[[0,72,.97,.62],[1,76,.7,.65],[2,79,1.32,.72,76],[3.5,76,.42,.59]]],
    ['Dm9',[[0,77,1.27,.71,74],[1.5,79,.43,.65],[2,81,1.72,.78,77]]],
    ['Em7',[[0,79,1.68,.74,76],[2,76,1.28,.67],[3.5,74,.42,.58]]],
    ['Fmaj7',[[0,77,1.36,.71],[1.5,79,.43,.63],[2,81,.84,.75,77],[3,79,.44,.63],[3.5,76,.42,.59]]],
    ['Gsus4',[[0,74,.9,.67],[1,72,.82,.6],[2,71,1.44,.58]],'G'],
    // C　縮回單線旋律。末小節的屬和弦留出休止，再回到開頭的 E5。
    ['Cmaj7',[[0,76,1.36,.66],[1.5,74,.42,.54],[2,72,.96,.6],[3,67,.72,.51]]],
    ['G/B',[[0,74,1.35,.61],[1.5,72,.4,.52],[2,71,1.55,.57]]],
    ['Am7',[[0,72,.94,.61],[1,71,.43,.52],[1.5,69,.41,.51],[2,67,.94,.56],[3,69,.7,.53]]],
    ['Em/G',[[0,71,1.31,.58],[1.5,67,.41,.51],[2,64,1.38,.54]]],
    ['Fmaj7',[[0,69,1.28,.57],[1.5,72,.43,.52],[2,76,.94,.6],[3,72,.71,.51]]],
    ['C/E',[[0,67,1.4,.55],[1.5,69,.39,.49],[2,72,1.3,.56]]],
    ['Dm7',[[0,65,.95,.53],[1,69,.8,.51],[2,72,.88,.56],[3,74,.67,.52]]],
    ['Gsus4',[[0,72,1.66,.55],[2,71,.66,.51],[2.75,67,.51,.48]],'G']
  ]
  function harmony(row,at) {
    return at>=2 && row[2] ? row[2] : row[0]
  }
  function leftHand(row,index) {
    const wide=index>=8 && index<16
    const pattern=wide?[0,2,0,1,3,2,1,2]:[0,2,1,2,3,2,1,2]
    if (row[0]==='Dm9') pattern[5]=4
    const velocity=[.47,.34,.39,.33,.42,.35,.37,.32]
    const notes=[]
    pattern.forEach((step,i)=>{
      if ((index===23 && i>=6) || (!wide && i===7 && index%2)) return
      const name=harmony(row,i/2), tones=chords[name]
      const bass=inversions[name]??tones[0]
      const pitch=i===0 ? 36+bass : 48+tones[step%tones.length]
      notes.push([i/2,pitch,i===0?1.65:.49,velocity[i]+(wide ? .05 : 0)])
    })
    return notes
  }

  // 輪廓以和弦音的高低順序記錄。每個音各自查詢落點，跨小節和掛留解決也跟得上。
  const themes=[
    [0,2,4,6],[7,5,4,2],[2,5,3,6],[2,4,3,5],
    [1,3,2,4],[4,6,7],[6,5,3,1],[5,3,2],
    [3,6,4,7],[0,3,1,4],[3,5,6],[1,2,4,5]
  ]
  const shapes=[[0,2,3,5],[0,3,1,4],[2,4,3,5],[1,5,2,4],[0,2,4,3],[5,3,2,0]]
  const rhythms=[[0,.75,1.5,2.5],[0,.5,1.75,2.5],[0,1,1.5,2.75],
    [0,.75,1.25,2],[0,2/3,4/3,2],[0,1,1.75,2.75]]
  function contour(star) {
    const seed=/^seed(\d+)$/.exec(star.id)
    if (seed && themes[+seed[1]]) return themes[+seed[1]]
    let hash=17
    for (const ch of star.message+star.author) hash=(hash*31+ch.codePointAt(0))>>>0
    return shapes[star.kind].slice(0,3+((hash>>>5)%2)).map(i=>i+hash%3)
  }
  function chordTone(name,degree) {
    const tones=[...chords[name]].sort((a,b)=>a-b)
    return 60+tones[degree%tones.length]+12*Math.floor(degree/tones.length)
  }
  function currentChord(t) {
    if (!track) return 'Cmaj7'
    // 補償秒數換算拍點時的浮點誤差，避免小節第一拍沿用上一個和弦。
    const pos=Math.max(0,(t-track.start)/beat)+1e-9
    return harmony(track.rows[Math.floor(pos/4)%track.rows.length],pos%4)
  }
  function motif(star,t=ctx?.currentTime??0) {
    return contour(star).map((v,i)=>chordTone(currentChord(t+rhythms[star.kind][i]*.33),v))
  }
  function star(story,preview=false) {
    if (!active() || sequence || waiting) return
    const now=ctx.currentTime
    if (preview && (now-lastHover<.25 || now-lastStar<1.62)) return
    lastHover=now
    if (!preview) {
      resetStars()
      duck(1.45)
      lastStar=now
    }
    const t=now+.025, notes=motif(story,t)
    if (preview) return piano(stars,notes[0],t,.027,.16)
    const rhythm=rhythms[story.kind]
    notes.forEach((n,i)=>{
      const time=t+rhythm[i]*.33
      const hold=i===notes.length-1 ? .54 : (rhythm[i+1]-rhythm[i])*.29
      // 掛留音不帶進下一個和弦。
      const edge=track ? 2*beat-(Math.max(0,time-track.start)+1e-9)%(2*beat) : hold
      piano(stars,n,time,.061-i*.005,Math.min(hold,edge))
    })
  }
  function constellation(list) {
    const progression=['Fmaj7','G6','Em7','Am7','Dm7']
    const rows=list.map((star,i)=>{
      const name=progression[i], rhythm=rhythms[star.kind], notes=contour(star)
      return [name,notes.map((degree,j)=>{
        const length=(j===notes.length-1?3.68:rhythm[j+1])-rhythm[j]-.07
        return [rhythm[j],chordTone(name,degree),length,[.64,.55,.61,.57][j]]
      })]
    })
    rows.push(['Cmaj7',[[0,76,.85,.58],[1,67,.83,.5],[2,72,1.48,.55]]])
    return rows
  }

  // 唯一的排程器只負責提前交付下一小節，音符與換和弦的時間都以音訊時鐘為準。
  function position(part) {
    return Math.max(0,(ctx.currentTime-part.start)/beat)%(part.rows.length*4)
  }
  function stopTrack(fade=.05) {
    clearInterval(musicTimer)
    clearTimeout(duckTimer)
    if (reverb) {
      window.Tone.Transport.stop()
      window.Tone.Transport.cancel(0)
    }
    if (!track) return
    const old=track
    track=null
    clearTimeout(old.light)
    fadeUntil=ctx.currentTime+fade
    retire(old.output,fade)
    if (old.pad) {
      old.pad.releaseAll()
      setTimeout(()=>{old.pad.dispose(); old.filter.dispose()},fade*1000+60)
    }
  }
  function startTrack(rows,offset,delay) {
    const now=ctx.currentTime
    delay=Math.max(delay,fadeUntil-now)
    const output=bus(room,0)
    output.gain.setValueAtTime(0,now+delay)
    output.gain.linearRampToValueAtTime(1,now+delay+(offset ? .75 : .18))
    track={rows,output,entry:now+delay,start:now+delay-offset*beat,next:Math.floor(offset/4)}
    if (samples) {
      const T=window.Tone
      track.filter=new T.Filter(700,'lowpass').connect(output)
      track.pad=new T.PolySynth(T.Synth,{
        oscillator:{type:'triangle'},envelope:{attack:1.8,decay:.6,sustain:.8,release:3}
      }).connect(track.filter)
      track.pad.volume.value=-21
    }
    musicTimer=setInterval(schedule,55)
    schedule()
  }
  function schedule() {
    if (!active() || !track) return
    const now=ctx.currentTime, part=track
    // 主執行緒短暫忙碌時略過過期小節，避免一次補播多組音符。
    part.next=Math.max(part.next,Math.floor((now-part.start)/(beat*4)))
    const start=part.start+part.next*beat*4
    if (sequence && part.next>=part.rows.length) {
      if (now>=start) stopSequence()
      return
    }
    if (start>now+.16) return
    const index=part.next++%part.rows.length, row=part.rows[index]
    if (sequence) {
      const light=sequence.highlight
      part.light=setTimeout(()=>light(index<part.rows.length-1?index:-1),Math.max(0,start-now)*1000)
    }
    const play=([at,n,len,velocity,harmonyNote],volume)=>{
      const t=start+at*beat
      if (t<now-.04 || t<part.entry-.001) return
      piano(part.output,n,t,volume*velocity,len*beat)
      if (harmonyNote) piano(part.output,harmonyNote,t+.012,volume*velocity*.45,len*beat*.87)
    }
    leftHand(row,index).forEach(note=>play(note,.083))
    row[1].forEach(note=>play(note,.122))
    // 弦樂只奏根音、五度、八度。最後一小節留白，讓尾音在循環前收乾淨。
    const strength=sequence ? .55 : [0,0,0,0,0,0,0,0,.38,.5,.6,.68,.8,.8,.78,.72,.69,.66,.62,.58,.42,.27,.13,0][index]
    if (part.pad && strength && start>=now-.04 && start>=part.entry-.001) {
      const root=48+chords[row[0]][0]
      part.pad.triggerAttackRelease([root,root+7,root+12].map(hz),3.5*beat,Math.max(start,now),strength)
    }
  }
  async function begin(rows,offset,delay) {
    const id=++revision
    stopTrack(delay)
    if (ctx) resetStars()
    const ok=await enable()
    if (id!==revision) return
    if (!ok) return quiet()
    startTrack(rows,offset,delay)
  }
  function playSequence(list,highlight) {
    if (sequence) return stopSequence()
    if (list.length<3 || list.length>5) return
    if (playing && track) resumeBeat=position(track)
    sequence={highlight}
    return begin(constellation(list),0,playing ? .48 : .08)
  }
  function stopSequence() {
    if (!sequence) return
    sequence.highlight(-1)
    sequence=null
    if (playing) return begin(score,resumeBeat,.38)
    quiet(.3)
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
