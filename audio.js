// 全站只在第一次開啟聲音時建立 AudioContext。遊戲音效直入母帶，不經夜空的長殘響。
const sound = (() => {
  let ctx, master, room, pulse, sky, keysIn, starsIn, samples, mixer, preparation
  let enabled=false, playing=false, clock=null, sequence=null, request=0, pendingStar=null
  let lastPage=-1, lastHover=-1, lastStroke=-1, lastStar=-2
  const bpm=80, step=60/bpm/4  // 一個十六分音符
  const hz=n=>440*2**((n-69)/12)
  const active=()=>enabled && ctx?.state==='running'
  function bus(output,level=1) {
    const node=ctx.createGain()
    node.gain.value=level
    node.connect(output)
    return node
  }
  function ramp(node,level,duration) {
    const now=ctx.currentTime, gain=node.gain
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(gain.value,now)
    gain.linearRampToValueAtTime(level,now+duration)
  }
  function build() {
    const Audio=window.AudioContext || window.webkitAudioContext
    ctx=new Audio()
    const safety=ctx.createDynamicsCompressor()
    safety.threshold.value=-16
    safety.ratio.value=4
    safety.connect(ctx.destination)
    master=bus(safety,.78)
    room=bus(master)
    sky=bus(master)
    keysIn=bus(sky)
    starsIn=bus(sky)
  }

  // 只在初始化時接線。樂器各有乾聲，三條平行發送共用同一組空間效果。
  async function createMixer(T) {
    T.setContext(new T.Context({context:ctx,lookAhead:.095,updateInterval:.025}))
    T.Transport.bpm.value=bpm
    T.Transport.timeSignature=4
    const eq=new T.EQ3({low:1.2,mid:0,high:1,lowFrequency:180,highFrequency:5200})
    const glue=new T.Compressor({threshold:-18,ratio:2,attack:.025,release:.25,knee:12})
    const limit=new T.Limiter(-1.5)
    eq.chain(glue,limit,ctx.destination)

    const tape=new T.Filter(2400,'lowpass')
    const echo=new T.PingPongDelay('8n.',.34)
    echo.wet.value=1
    tape.chain(echo,sky)
    const shimmer=new T.PitchShift({pitch:12,windowSize:.08})
    const halo=new T.Reverb({decay:4.2,wet:.65})
    shimmer.chain(new T.Filter(3800,'lowpass'),halo,new T.Volume(-15),sky)
    const space=new T.Reverb({decay:2.8,wet:.35}).connect(sky)
    function send(source,target,amount) {
      const gain=new T.Gain(amount).connect(target)
      source.connect(gain)
      return gain.gain
    }

    // 主曲低通只作用在伴奏，讓連線時的星音仍有清楚的高頻。
    const music=new T.Filter(18000,'lowpass').connect(sky)
    const felt=new T.Filter(4300,'lowpass').connect(music)
    send(felt,space,.28)
    send(felt,shimmer,.55)
    // 取鋸齒波的低次泛音，混入三角波的奇次泛音，避開尖銳的高頻。
    const bass=new T.MonoSynth({
      oscillator:{type:'custom',partials:[1,.22,.17,.09,.04]},
      filter:{type:'lowpass',rolloff:-12,Q:.6},
      filterEnvelope:{attack:.04,decay:.32,sustain:.32,release:.32,baseFrequency:130,octaves:2},
      envelope:{attack:.035,decay:.22,sustain:.7,release:.18},portamento:.022,volume:-21
    })
    bass.chain(new T.Filter(470,'lowpass'),new T.Distortion(.08),music)
    const chorus=new T.Chorus(1.8,2.5,.35).start()
    const tremolo=new T.Tremolo(3.2,.22).start()
    chorus.chain(tremolo,music)
    send(tremolo,space,.25)
    const rhodes=new T.PolySynth(T.FMSynth,{
      harmonicity:2,modulationIndex:1.6,oscillator:{type:'sine'},modulation:{type:'sine'},
      envelope:{attack:.018,decay:.58,sustain:.22,release:.48},
      modulationEnvelope:{attack:.008,decay:.23,sustain:.08,release:.25}
    }).connect(chorus)
    rhodes.volume.value=-22
    const width=new T.StereoWidener(.7)
    const cutoff=new T.Filter(450,'lowpass')
    width.chain(cutoff,music)
    const padSend=send(cutoff,shimmer,.13)
    send(cutoff,space,.34)
    const pads=['triangle','sine'].map((type,i)=>{
      const synth=new T.PolySynth(T.Synth,{
        oscillator:{type},envelope:{attack:1.04,decay:.62,sustain:.74,release:1.22}
      }).connect(width)
      synth.volume.value=i ? -30 : -25
      return synth
    })
    const drums=new T.Gain(1).connect(music)
    send(drums,space,.14)
    const brush=new T.NoiseSynth({
      noise:{type:'white'},envelope:{attack:.012,decay:.088,sustain:0,release:.032},volume:-26
    })
    brush.chain(new T.Filter(1200,'highpass'),new T.Filter(3400,'bandpass'),drums)
    const leadFx=new T.Chorus(.86,3.1,.27).start().connect(music)
    send(leadFx,tape,.22)
    send(leadFx,shimmer,.8)
    send(leadFx,space,.29)
    const lead=new T.PolySynth(T.FMSynth,{
      harmonicity:3,modulationIndex:.86,modulation:{type:'sine'},
      envelope:{attack:.034,decay:.41,sustain:.32,release:.49},
      modulationEnvelope:{attack:.006,decay:.14,sustain:.035,release:.24}
    }).connect(leadFx)
    lead.volume.value=-19

    const starFx=new T.Chorus(1.25,2.8,.32).start().connect(sky)
    send(starFx,tape,.28)
    send(starFx,shimmer,.95)
    send(starFx,space,.37)
    const chime=new T.Panner(0).connect(starFx)
    const wind=new T.NoiseSynth({
      noise:{type:'pink'},envelope:{attack:.12,decay:.38,sustain:.05,release:.18},volume:-16
    })
    const breeze=new T.AutoFilter({frequency:.63,baseFrequency:550,octaves:2,
      filter:{type:'bandpass',Q:1.4}}).start()
    wind.chain(breeze,starFx)
    const pedal=new T.PolySynth(T.FMSynth,{
      harmonicity:2,modulationIndex:.91,modulation:{type:'sine'},
      envelope:{attack:.22,decay:.45,sustain:.38,release:.76}
    })
    pedal.volume.value=-21
    pedal.chain(new T.Distortion(.06),new T.Tremolo(2.3,.18).start(),starFx)
    const pluck=new T.PolySynth(T.MonoSynth,{
      oscillator:{type:'triangle'},envelope:{attack:.008,decay:.19,sustain:.1,release:.21},
      filterEnvelope:{attack:.01,decay:.18,sustain:.08,release:.17,baseFrequency:520,octaves:2.4}
    }).connect(starFx)
    pluck.volume.value=-18
    // 原生的短音與取樣也走相同的軌道。所有發送的回程都位於夜空靜音開關之前。
    const input=target=>{
      const gain=ctx.createGain()
      T.connect(gain,target)
      return gain
    }
    const kickIn=input(drums), sparkle=input(leadFx), metal=input(chime)
    await Promise.all([space.ready,halo.ready])
    master.disconnect()
    T.connect(master,eq)
    keysIn.disconnect()
    T.connect(keysIn,felt)
    starsIn.disconnect()
    T.connect(starsIn,starFx)
    return {T,music,bass,rhodes,pads,cutoff,padSend,brush,lead,kickIn,sparkle,
      chime,metal,wind,pedal,pluck,poly:[rhodes,...pads,lead,pedal,pluck]}
  }

  // Salamander Grand Piano by Alexander Holm, CC BY 3.0, Tonejs/audio。
  const keys=['C3','Ds3','Fs3','A3','C4','Ds4','Fs4','A4','C5','Ds5','Fs5','A5','C6']
  async function load() {
    const status=$('#music').dataset
    status.instrument='keyboard'
    if (!window.Tone) await loadScript($('#tone-source').content.querySelector('script').src)
    const T=window.Tone
    mixer=await createMixer(T)
    const bank=await Promise.all(keys.map(key=>
      T.ToneAudioBuffer.load('https://tonejs.github.io/audio/salamander/'+key+'.mp3')))
    if (bank.every(b=>b?.duration>0)) {
      samples=bank
      status.instrument='salamander'
    }
  }
  function prepare() {
    if (!navigator.onLine) {
      if (!samples) $('#music').dataset.instrument='keyboard'
      return
    }
    if (!preparation) {
      // 同一個載入工作供所有開關共用。CDN 過慢時先用本機琴音，不另起排程。
      let timeout
      const fallback=new Promise(resolve=>{timeout=setTimeout(resolve,5000)})
      const ready=load().catch(()=>{if (!window.Tone) preparation=null})
      preparation=Promise.race([ready,fallback]).finally(()=>clearTimeout(timeout))
    }
    return preparation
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
      ramp(master,.78,.03)
      ramp(sky,1,.08)
      buttons()
      await Promise.all([resumed,prepare()])
      buttons()
      return active()
    } catch {
      $('#audio span').textContent='無法開啟聲音'
      return false
    }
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
      if (clock) stopClock()
      playing=true
      begin()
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

  // C 大調，和弦表由根音開始。旋律寫法為 [十六分拍, MIDI 音高, 長度, 力度]。
  // 81=A5。相同的旋律動機在 A 留白、B 補完、C 拉高，最後退回鋼琴。
  const chords={
    Cmaj9:[0,4,7,11,2], Cmaj7:[0,4,7,11], C6:[0,4,7,9], 'C/E':[0,4,7],
    Fmaj9:[5,9,0,4,7], Fmaj7:[5,9,0,4], G6:[7,11,2,4], 'G/B':[7,11,2],
    Gsus4:[7,0,2], G:[7,11,2], Em7:[4,7,11,2], Am7:[9,0,4,7],
    Am9:[9,0,4,7,11], Dm9:[2,5,9,0,4], Dm7:[2,5,9,0]
  }
  const score=[
    // A　先讓琴鍵和回聲互相應答。
    ['Cmaj9',[[4,76,4,.52],[10,74,2,.43],[12,72,3,.47]]],
    ['G/B',[[2,71,5,.45],[10,67,3,.4]]],
    ['Am9',[[4,72,3,.52],[8,76,5,.54]]],
    ['Em7',[[0,74,6,.46],[9,71,3,.4]]],
    ['Fmaj9',[[2,69,2,.43],[4,72,5,.51],[12,76,3,.55]]],
    ['C/E',[[0,76,4,.48],[6,72,4,.43]]],
    ['Dm9',[[3,69,3,.46],[8,72,3,.49],[12,74,3,.53]]],
    ['Gsus4',[[0,72,6,.49],[8,71,4,.44]],'G'],
    // B　四音副句第一次唱完整，氣刷落在弱拍。
    ['Fmaj9',[[0,76,5,.68],[6,72,2,.53],[8,69,3,.58],[12,72,3,.56]]],
    ['G6',[[0,74,5,.66],[6,71,2,.52],[8,67,3,.55],[12,71,2,.53],[14,74,2,.59]]],
    ['Em7',[[0,76,6,.69],[7,74,1,.51],[8,71,4,.55],[13,67,2,.49]]],
    ['Am9',[[0,69,5,.6],[8,72,4,.59],[13,76,2,.57]]],
    ['Dm9',[[0,77,6,.7],[6,76,2,.57],[8,74,3,.6],[12,72,3,.54]]],
    ['Em7',[[0,71,4,.57],[5,74,2,.53],[8,76,6,.64]]],
    ['Fmaj9',[[0,72,3,.56],[4,76,3,.62],[8,77,5,.68],[14,79,2,.61]]],
    ['Gsus4',[[0,79,5,.68],[6,74,2,.53],[8,71,4,.54]],'G'],
    // C　主題上移，長音的空隙交給高音碎光。
    ['Cmaj9',[[0,79,6,.76],[6,76,2,.61],[8,72,3,.63],[12,76,3,.67]]],
    ['G/B',[[0,74,5,.69],[6,71,2,.55],[8,74,3,.63],[12,79,3,.73]]],
    ['Am9',[[0,81,6,.79],[6,79,2,.64],[8,76,4,.67],[13,72,2,.54]]],
    ['Em7',[[0,71,3,.56],[4,74,3,.62],[8,76,6,.69]]],
    ['Fmaj9',[[0,77,4,.71],[5,79,2,.63],[8,81,7,.8]]],
    ['G6',[[0,79,5,.76],[6,76,2,.6],[8,74,3,.62],[12,71,3,.56]]],
    ['Dm9',[[0,72,3,.56],[4,74,3,.63],[8,77,4,.71],[13,76,2,.57]]],
    ['Gsus4',[[0,74,4,.66],[4,72,3,.59],[8,71,5,.54]],'G'],
    // D　減去鼓和碎光，尾奏把第一句留給下一輪。
    ['Cmaj9',[[0,76,5,.63],[6,74,2,.51],[8,72,5,.55]]],
    ['Em7',[[0,71,6,.52],[9,67,4,.43]]],
    ['Am7',[[2,69,4,.49],[8,72,3,.54],[12,76,3,.57]]],
    ['G6',[[0,74,6,.52],[8,71,4,.45]]],
    ['Fmaj7',[[0,69,3,.49],[4,72,4,.52],[10,76,4,.54]]],
    ['C/E',[[0,72,6,.48],[10,67,3,.41]]],
    ['Dm7',[[0,65,4,.42],[6,69,2,.41],[8,72,5,.48]]],
    ['Gsus4',[[0,72,6,.47],[8,71,3,.4],[12,67,2,.37]],'G']
  ]
  const filterCurve=[
    420,440,470,450,490,455,470,490, 560,630,700,770,860,930,1020,1100,
    1500,1740,1890,2020,2200,2150,2100,2030, 1720,1480,1240,990,780,610,500,420
  ]
  // 各段左手分解和弦的拍點及級數。轉位和弦只改變最低音。
  const patterns=[
    [[0,0],[4,2],[7,4],[10,1],[14,3]],
    [[0,0],[3,2],[6,3],[8,1],[11,4],[14,2]],
    [[0,0],[2,2],[5,4],[7,3],[8,1],[10,2],[13,3],[15,4]],
    [[0,0],[4,2],[8,1],[11,3]]
  ]
  function harmony(index,tick) {
    const row=score[index]
    return tick>=8 && row[2] ? row[2] : row[0]
  }
  function note(name,degree,octave=4) {
    const tones=chords[name]
    return 12*(octave+1)+tones[degree%tones.length]
  }
  const bassNote=name=>36+({'G/B':11,'C/E':4}[name]??chords[name][0])
  function band(index,tick,t) {
    const section=Math.floor(index/8), peak=section===2
    const name=harmony(index,tick), row=score[index]
    const n=(degree,octave)=>note(name,degree,octave)
    const m=mixer
    const key=patterns[section].find(([at])=>at===tick)
    if (key && !(index===31 && tick>8)) {
      const degree=key[1]
      const pitch=degree===0 ? n(0,3) : n(degree,degree===2 ? 3 : 4)
      piano(keysIn,pitch,t,[.05,.041,.045,.042][section]*(tick%4 ? .74 : 1),step*2.8)
    }
    for (const [at,pitch,duration,v] of row[1]) {
      if (tick!==at) continue
      if (!m || section===0 || section===3) piano(keysIn,pitch,t,.12*v,duration*step)
      else m.lead.triggerAttackRelease(hz(pitch),duration*step*.94,t,v)
    }
    if (!m) return
    if (tick===0) {
      m.cutoff.frequency.rampTo(filterCurve[index],2.8,t)
      m.padSend.rampTo(peak ? .86 : section===1 ? .34 : .13,1.4,t)
    }
    const half=!!row[2]
    if (tick===0 || (half && tick===8)) {
      const length=(half ? 6.5 : 13.6)*step
      const padLevel=[.32,.48,.68,.38][section]
      m.pads[0].triggerAttackRelease([n(0,3),n(2)].map(hz),length,t,padLevel)
      m.pads[1].triggerAttackRelease([n(1),n(3)].map(hz),length,t,padLevel*.9)
      m.bass.triggerAttackRelease(hz(bassNote(name)),peak ? 6*step : length,t,peak ? .78 : .56)
    }
    if (peak && !half && (tick===7 || tick===11)) {
      m.bass.triggerAttackRelease(hz(tick===7 ? n(2,2) : bassNote(name)),3.2*step,t,.62)
    }
    if (tick===3 || (tick===10 && section!==0)) {
      m.rhodes.triggerAttackRelease([n(1,3),n(3),n(2)].map(hz),step*(peak ? 3 : 4.6),t,peak ? .54 : .41)
    }
    if (section===1 || peak) {
      if (tick===4 || tick===12 || (peak && (tick===2 || tick===10 || tick===15))) {
        m.brush.triggerAttackRelease(.065,t,tick%4 ? .29 : .68)
      }
    }
    if (peak) {
      if (tick===0 || tick===8 || (tick===11 && index%2===0))
        voice(m.kickIn,106,tick===0 ? .17 : .115,t,.32,'sine',.008,43)
      if (tick===5 || tick===13) {
        const glints=tick===5 ? [0,2,1,3] : [3,1,2,0]
        glints.forEach((d,i)=>voice(m.sparkle,hz(n(d,5)),[.006,.011,.015,.008][i],t+i*.066,.16,'sine',.018))
      }
    }
  }

  // 每顆星記住節奏與級數，實際音高在發聲的那一拍才查表。
  const timbres=['chime','grain','pedal','pluck','grain','wind']
  const rhythms=[[0,3,7,11],[0,2,6,10],[0,4,7,12],[0,3,5,10],[0,2,4,8],[0,5,9,12]]
  const shapes=[[0,2,1,3],[2,1,3,0],[1,3,2,0],[0,1,2,1],[3,2,0,1],[2,1,0,2]]
  function motif(star) {
    let hash=17
    for (const ch of star.message+star.author) hash=(hash*31+ch.codePointAt(0))>>>0
    const kind=star.kind
    return {type:timbres[kind],rhythm:rhythms[kind],shape:shapes[kind],
      shift:hash%3,pan:(hash%2 ? 1 : -1)*.55}
  }
  function strike(part,i,name,t,preview=false) {
    const {type,shape,shift,pan}=part
    const degree=shape[i]+shift
    const n=(d=degree,octave=4)=>note(name,d,octave)
    const m=mixer, quiet=preview ? .29 : 1
    if (!m) return piano(starsIn,n(),t,.061*quiet,.36)
    if (type==='chime') {
      m.chime.pan.rampTo(i%2 ? pan : -pan,.12,t)
      const f=hz(n(degree,5))
      for (const [ratio,level,len] of [[1,.041,.85],[2.73,.009,.38],[4.16,.003,.23]]) {
        voice(m.metal,f*ratio,level*quiet,t,len,'sine',.008)
      }
    } else if (type==='wind') {
      if (i===0) m.wind.triggerAttackRelease(preview ? .09 : .45,t,quiet*.85)
      if (!preview) voice(starsIn,hz(n()),.027,t,.56,'sine',.11)
    } else if (type==='pedal') {
      const pitches=preview ? [n()] : [n(),n(degree+2,3)]
      m.pedal.triggerAttackRelease(pitches.map(hz),preview ? .18 : .47,t,.57*quiet)
    } else if (type==='grain') {
      const count=preview ? 2 : 5
      for (let j=0;j<count;j++) {
        const pitch=n(degree+[0,2,1,3,2][j],5)
        voice(starsIn,hz(pitch),[.018,.023,.027,.016,.009][j]*quiet,t+j*.032,.125,'sine',.011)
      }
    } else {
      m.pluck.triggerAttackRelease(hz(n()),.23,t,.65*quiet)
    }
  }
  function star(story,preview=false) {
    if (!active() || sequence) return
    const now=ctx.currentTime
    if (preview && (clock?.solo || now-lastHover<.26 || now-lastStar<1.36)) return
    if (!preview && now-lastStar<.085) return
    lastHover=now
    if (!preview) lastStar=now
    if (!playing && !clock) ramp(sky,1,.055)
    const part=motif(story)
    if (preview) {
      const pos=clock ? Math.max(0,Math.floor((now+.025-clock.start)/step)) : 0
      return strike(part,0,playing ? harmony(Math.floor(pos/16)%32,pos%16) : 'Cmaj9',now+.025,true)
    }
    // 點星只替換尚未奏出的星音，不改變主曲的時鐘、增益或濾波器。
    if (playing && !clock) {
      pendingStar=part
      return
    }
    if (!clock) startClock()
    clock.solo={part,start:clock.next}
  }
  function setFocus(on) {
    if (mixer) mixer.music.frequency.rampTo(on ? 850 : 18000,on ? .65 : 1.22)
  }
  function playSequence(list,highlight) {
    if (sequence) return stopSequence()
    if (list.length<3 || list.length>5) return
    pendingStar=null
    sequence={parts:list.map(motif),highlight,start:0}
    if (clock && playing) {
      clock.solo=null
      sequence.start=Math.ceil(clock.next/4)*4
      setFocus(true)
      buttons()
    } else {
      if (clock) stopClock()
      begin()
    }
  }
  function stopSequence() {
    if (!sequence) return
    sequence.highlight(-1)
    sequence=null
    setFocus(false)
    if (!playing) {
      request++
      stopClock()
    }
    buttons()
  }

  // Tone.Transport 每十六分音符回呼一次。沒有 Tone.js 時才用本機時鐘。
  function perform(c,tick,t) {
    const bar=Math.floor(tick/16)%score.length, at=tick%16
    c.next=tick+1
    if (sequence) {
      const seq=sequence
      const elapsed=tick-seq.start, i=Math.floor(elapsed/16)
      if (i>=seq.parts.length) {
        stopSequence()
        if (!playing) return
      } else if (i>=0) {
        const part=seq.parts[i], local=elapsed%16
        if (local===0) {
          const light=()=>{if (sequence===seq) seq.highlight(i)}
          if (mixer) mixer.T.Draw.schedule(light,t)
          else light()
        }
        const j=part.rhythm.indexOf(local)
        if (j>=0) strike(part,j,harmony(bar,at),t)
      }
    }
    if (playing || sequence) band(bar,at,t)
    if (c.solo) {
      const {part,start}=c.solo
      const offset=tick-start
      const phrase=part.rhythm.map(at=>Math.round(at/2))
      const i=phrase.indexOf(offset)
      if (i>=0) strike(part,i,playing ? harmony(bar,at) : 'Cmaj9',t)
      if (offset>=phrase[3]) c.solo=null
    }
    if (!playing && !sequence && !c.solo) stopClock()
  }
  function startClock() {
    if (clock) return
    const c=clock={start:ctx.currentTime+.13,next:0,transport:mixer?.T.Transport}
    if (c.transport) {
      c.transport.scheduleRepeat(time=>{
        if (clock!==c || !active()) return
        const tick=Math.round((time-c.start)/step)
        if (tick>=c.next) perform(c,tick,time)
      },'16n',0)
      c.transport.start(c.start,0)
    } else {
      c.timer=setInterval(()=>{
        if (clock!==c || !active()) return
        const now=ctx.currentTime
        c.next=Math.max(c.next,Math.floor((now-c.start)/step))
        const t=c.start+c.next*step
        if (t<now+.09) perform(c,c.next,Math.max(now,t))
      },40)
    }
  }
  function stopClock() {
    if (!clock) return
    const c=clock
    clock=null
    clearInterval(c.timer)
    if (c.transport) {
      c.transport.stop()
      c.transport.cancel(0)
    }
  }
  async function begin() {
    const id=++request
    const ok=await enable()
    if (id!==request) return
    if (!ok) return quiet()
    setFocus(!!sequence)
    startClock()
    if (pendingStar) {
      clock.solo={part:pendingStar,start:clock.next}
      pendingStar=null
    }
  }
  function stopPulse() {
    if (!pulse) return
    const old=pulse
    pulse=null
    ramp(old,0,.012)
    setTimeout(()=>old.disconnect(),70)
  }
  function quiet(fade=.07) {
    request++
    playing=false
    pendingStar=null
    sequence?.highlight(-1)
    sequence=null
    stopClock()
    stopPulse()
    if (ctx) {
      ramp(sky,0,fade)
      for (const input of [keysIn,starsIn]) {
        for (const source of input.sources||[]) source.stop(ctx.currentTime+fade)
      }
    }
    if (mixer) {
      for (const synth of mixer.poly) synth.releaseAll()
      mixer.bass.triggerRelease()
      mixer.wind.triggerRelease()
      mixer.brush.triggerRelease()
      setFocus(false)
    }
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
  return {init,page,pencil,whistle,star,playSequence,stopSequence,heartbeat,stopPulse,impact,quiet,motif,
    wood,drop:()=>thump(134,.31,.39),receive}
})()
