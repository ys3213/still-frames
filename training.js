// 球場採 600 × 480 的戰術圖座標。SVG 畫線，HTML 按鈕負責觸控與鍵盤。
const drills = [
  {
    name:'封死強攻斜線', hitter:0, front:[1,2], back:0, start:[0,4,2],
    clue:'牛島在 A 起跳，最擅長往右後方打大斜線。兩名攔網手從中間往左併攏，西谷負責直線。',
    hint:'前排守 B、C，兩雙手之間不留空隙。後排守 A，跟牛島站在同一條線上。',
    why:'旭和月島併攏封住斜線，牛島只能沿邊線扣球。西谷早就在 A 等他了。'
  },
  {
    name:'留縫誘導，補防直線', hitter:0, front:[1,3], back:0, start:[1,2,3],
    clue:'牛島仍從 A 進攻。這次前排要讓出正中央，等牛島揮臂再合攏，西谷得防他臨時改打直線。',
    hint:'前排在 B、D 夾住 C，等牛島看準中路再關門。直線沒人攔，西谷要補後排 A。',
    why:'牛島看見兩人往 C 合攏，臨時改打直線。西谷守住 A，順利把球墊回網前。'
  },
  {
    name:'局末決勝聯防陷阱', hitter:3, front:[2,4], back:2, start:[0,3,4],
    clue:'牛島移到 D。前排在他正對面留一道縫，引他出手再封住。球若擦過指尖，會往後排中央偏。',
    hint:'兩人站在前排 C、E，等牛島打向 D 再往中間封。西谷守後排 C，準備接偏掉的球。',
    why:'牛島朝 D 扣下去，兩人及時合攏。球擦過攔網往中路偏，西谷從 C 救起了這一球。'
  }
]
const volleyball = `<svg class="volley" viewBox="0 0 40 40" aria-hidden="true">
  <circle cx="20" cy="20" r="19" fill="#ffd451" stroke="#ffefbc"/>
  <g fill="#245483" stroke="#18344b" stroke-width=".7">
    ${[0,120,240].map(a=>`<path transform="rotate(${a} 20 20)" d="M20 20Q21 8 32 6Q36 9 38 15Q26 12 20 20Z"/>`).join('')}
  </g>
  <path d="M20 20Q9 15 9 5M20 20Q19 32 6 32M20 20Q32 24 37 15" fill="none" stroke="#926022"/>
</svg>`
function floorArt(id) {
  return `<svg class="markings" viewBox="0 0 600 480" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="${id}-fan" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="#f2af78" stop-opacity=".4"/><stop offset="1" stop-color="#f2af78" stop-opacity=".04"/>
      </linearGradient>
      <pattern id="${id}-mesh" width="9" height="8" patternUnits="userSpaceOnUse"><path d="M0 0H9V8" stroke="#f6efcc" stroke-width="1"/></pattern>
    </defs>
    <path d="M30 0V444H570V0M30 249H570" stroke="#e5e9d1" stroke-width="2" opacity=".72"/>
    <path class="fan" fill="url(#${id}-fan)"/>
    <path d="M12 120H588V136H12Z" fill="url(#${id}-mesh)" stroke="#e3e9d6"/>
    <path d="M18 111V145M582 111V145" stroke="#f08b58" stroke-width="7"/>
    <path class="trail" stroke="#fff2bc" stroke-width="4" stroke-linecap="round" stroke-dasharray="9 10"/>
  </svg>${volleyball}`
}
function place(el,x,y) {
  el.style.left = x/6+'%'
  el.style.top = y/4.8+'%'
}
const boardX = col => 84+108*col
const column = n => 'ABCDE'[n]

// 先找漏掉的前排球路，前排守對才判斷後排補位。
function solveFormation(level, spots) {
  const {front,back,why} = drills[level]
  const gap = front.find(c=>!spots.slice(0,2).includes(c))
  if (gap !== undefined) {
    // 未封住斜線時，攻手選擇後排尚未覆蓋的深區。
    const deep = level===2 ? [0,1] : [4,3]
    const end = deep.find(c=>c!==spots[2])
    return {win:false, lane:gap, end,
      text:'前排 '+column(gap)+' 漏了，球落在後排 '+column(end)+'。'+
        (level===0?'把兩人往中間靠，封住斜線。':'讓兩名攔網手分站在預留空檔的兩側。')}
  }
  const lane = level===2 ? 3 : 0
  if (spots[2] !== back) return {win:false, lane, end:back,
    text:level===2?'球擦過 D 的攔網，偏向後排 C。西谷得往中路補。':'牛島避開攔網，沿 A 直線扣下。把西谷移到同一側的邊線。'}
  return {win:true, lane, end:back, text:why}
}
function initBoard() {
  const board = $('#board'), serve = $('#serve'), review = $('#review')
  const names = ['#3 旭','#11 月島','#4 西谷']
  board.innerHTML = floorArt('board') + '<div class="hitter">#1 牛島<span>左手重扣</span></div><span class="front-label">前排攔網區</span><span class="back-label">後排防守區</span>'
  const ball = board.querySelector('.volley'), trail = board.querySelector('.trail')
  const cells = []
  let level = 0, spots, picked, drag, animation, ignoreClick
  const hint = $('#hint'), solution = $('#solution')
  hint.onclick=()=>{
    solution.hidden=!solution.hidden
    hint.setAttribute('aria-expanded',!solution.hidden)
    hint.textContent=solution.hidden?'查看戰術思路':'收起戰術思路'
  }
  for (let row=0; row<2; row++) for (let col=0; col<5; col++) {
    const cell = document.createElement('button')
    cell.className = 'cell'
    cell.dataset.col = col
    cell.dataset.row = row
    place(cell,boardX(col),row ? 352 : 192)
    board.append(cell)
    cells.push(cell)
    cell.onclick = e => {
      // 放開拖曳後，瀏覽器可能對捕捉指標的原格送出 click。鍵盤點擊仍要保留。
      if (drag || (ignoreClick && e.detail)) return
      const piece = occupant(row,col)
      if (piece >= 0) {
        select(piece)
      } else move(row,col)
    }
  }
  function occupant(row,col) {
    return spots.findIndex((slot,i)=>slot===col && Number(i===2)===row)
  }
  function paint() {
    for (const cell of cells) {
      const row = Number(cell.dataset.row), col = Number(cell.dataset.col)
      const piece = occupant(row,col)
      const name = piece < 0 ? column(col) : names[piece]
      cell.textContent = name
      cell.dataset.letter = column(col)
      cell.dataset.piece = piece
      cell.setAttribute('aria-pressed', piece>=0 && piece===picked)
      cell.setAttribute('aria-label', (row?'後排':'前排')+column(col)+(piece>=0?' '+name:' 空位'))
    }
  }
  function select(piece) {
    picked = piece
    paint()
    if (!animation && !board.dataset.result)
      review.textContent = names[picked]+'　請選'+(picked===2?'後排防守區':'前排攔網區')+'的空格。'
  }
  function edit() {
    cancelAnimationFrame(animation)
    animation = null
    serve.disabled = false
    serve.textContent = '發球模擬'
    board.removeAttribute('data-result')
    trail.removeAttribute('d')
    ball.style.transform=''
    place(ball,boardX(drills[level].hitter),93)
    review.textContent=''
    for (const cell of cells) cell.classList.remove('leak')
  }
  function move(row,col) {
    if (Number(picked===2)!==row) {
      review.textContent = row ? '先點西谷，就可以調整後排站位。' : '先點旭或月島，再選前排的格子。'
      return
    }
    const other = occupant(row,col)
    if (other === picked) return
    if (other>=0) spots[other] = spots[picked]
    spots[picked] = col
    edit()
    review.textContent = names[picked]+' 已移到'+(row?'後排':'前排')+' '+column(col)+'。'
    sound.wood()
    paint()
  }
  board.onpointerdown = e => {
    const cell = e.target.closest('.cell')
    if (drag || e.button!==0 || e.isPrimary===false) return
    ignoreClick=false
    if (!cell || +cell.dataset.piece<0) return
    select(+cell.dataset.piece)
    drag = {id:e.pointerId,x:e.clientX,y:e.clientY,cell}
    if (e.isTrusted) cell.setPointerCapture(e.pointerId)
  }
  board.onpointermove = e => {
    if (!drag || drag.id!==e.pointerId) return
    const x=e.clientX-drag.x, y=e.clientY-drag.y
    if (Math.hypot(x,y)<5 && !drag.moved) return
    drag.moved=true
    drag.cell.style.translate = x+'px '+y+'px'
    drag.cell.classList.add('dragging')
  }
  function cancelDrag() {
    if (!drag) return
    const {cell,id}=drag
    drag=null
    cell.style.translate=''
    cell.classList.remove('dragging')
    if (cell.hasPointerCapture(id)) cell.releasePointerCapture(id)
  }
  function release(e) {
    if (!drag || drag.id!==e.pointerId) return
    const moved=drag.moved || Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>=5
    cancelDrag()
    if (!moved || e.type!=='pointerup') return
    ignoreClick=true
    const rect=board.getBoundingClientRect()
    const x=(e.clientX-rect.left)*600/rect.width
    const y=(e.clientY-rect.top)*480/rect.height
    if (x>=30 && x<=570 && y>=136 && y<=444)
      move(Number(y>265),Math.min(4,Math.floor((x-30)/108)))
  }
  board.onpointerup = board.onpointercancel = board.onlostpointercapture = release
  window.addEventListener('blur',cancelDrag)
  function reset() {
    cancelDrag()
    edit()
    const task=drills[level]
    spots = [...task.start]
    picked = 0
    if (!solution.hidden) hint.click()
    solution.textContent=task.hint
    $('#task').textContent = task.name
    $('#scout').textContent = task.clue
    $('.rounds').textContent = '第 '+(level+1)+' 關　／　共 3 關'
    const x=boardX(task.hitter)
    place($('#board .hitter'),x,44)
    place(ball,x,93)
    $('#board .fan').setAttribute('d',`M${x} 93L42 422Q300 471 558 422Z`)
    trail.removeAttribute('d')
    paint()
  }
  $('#reset-board').onclick=reset
  serve.onclick=()=>{
    if (animation || drag) return
    if (board.dataset.result==='lost') {
      edit()
      review.textContent='站位已保留。移動背號後，再按發球模擬。'
      return
    }
    if (board.dataset.result==='win') {
      if (level===2) {
        $('#defense').scrollIntoView({block:'center'})
        $('#receive').focus({preventScroll:true})
      } else { level++; reset() }
      return
    }
    sound.quiet()
    serve.disabled = true
    const outcome=solveFormation(level,spots)
    const smash=[boardX(drills[level].hitter),93]
    const net=[boardX(outcome.lane),192]
    const landing=[boardX(outcome.end),352]
    const path=[smash,net,landing,outcome.win?[302,212]:[landing[0]+28,422]]
    const duration = reduce.matches ? 0 : 1100
    const start=performance.now()
    review.textContent='牛島起跳，注意他選的球路。'
    trail.style.stroke=outcome.win?'#ffeb99':'#ff9075'
    function simulate(now) {
      const ratio=duration ? Math.min(1,Math.max(0,(now-start)/duration)) : 1
      const stage=ratio*(path.length-1)
      const step=Math.min(path.length-2,Math.floor(stage)), t=stage-step
      const [sx,sy]=path[step], [tx,ty]=path[step+1]
      const x=sx+(tx-sx)*t, y=sy+(ty-sy)*t
      const arc=4*t*(1-t)
      place(ball,x,y-arc*(step===path.length-2?34:12))
      ball.style.transform='translate(-50%,-50%) rotate('+ratio*540+'deg) scale('+(1+arc*.36)+')'
      trail.setAttribute('d','M'+path.slice(0,step+1).concat([[x,y]]).join(' L'))
      if (ratio<1) {
        animation=requestAnimationFrame(simulate)
        return
      }
      animation=null
      const passed=outcome.win
      serve.disabled = false
      if (!passed) {
        cells[outcome.lane].classList.add('leak')
        cells[5+outcome.end].classList.add('leak')
      }
      board.dataset.result=passed?'win':'lost'
      review.textContent=outcome.text
      serve.textContent=passed ? (level===2?'去接下一球 ↓':'下一關 →') : '調整站位再試一次'
      if (passed) sound.whistle()
      else sound.drop()
    }
    animation=requestAnimationFrame(simulate)
  }
  reset()
}

const zoneNames=['左直線','中路','大斜線']
const zoneX = lane => 120+180*lane
function makeRally() {
  const balls=[]
  for (let i=0;i<6;i++) {
    const spin = [2,4,5].includes(i)
    const choices = [0,1,2].filter(n=>n!==balls.at(-1)?.end)
    const end=choices[Math.floor(Math.random()*choices.length)]
    const from=spin ? (end===1 ? (Math.random()<.5 ? 0 : 2) : 1) : end
    balls.push({from,end,ms:1520-i*126})
  }
  return balls
}
function initDefense() {
  const court=$('#zones'), button=$('#receive'), result=$('#receive-result')
  court.innerHTML=floorArt('zones')+`
    <div class="hitter">#1 牛島</div><div class="spin"></div><output class="count"></output>
    <div class="lanes">${zoneNames.map((name,i)=>`<button><kbd>${'ASD'[i]}</kbd>${name}</button>`).join('')}</div>
    <span class="landing"></span><span class="libero">#4 西谷</span><b class="nice" role="status"></b>`
  const lanes=[...court.querySelectorAll('button')], ball=$('#zones .volley')
  const ring=$('.landing'), player=$('.libero'), badge=$('.nice')
  place($('#zones .hitter'),120,48)
  let position=1, running=false, balls, index, streak, best, saves, raf, timer
  function move(n) {
    position=Math.min(2,Math.max(0,n))
    place(player,zoneX(position),358)
    lanes.forEach((lane,i)=>lane.setAttribute('aria-pressed',position===i))
  }
  move(1)
  lanes.forEach((lane,i)=>lane.onclick=()=>move(i))
  const strip=$('.lanes')
  function slide(e) {
    const rect=strip.getBoundingClientRect()
    move(Math.floor(3*(e.clientX-rect.left)/rect.width))
  }
  strip.onpointerdown=e=>{
    if (e.isPrimary===false || e.button!==0) return
    if (e.isTrusted) strip.setPointerCapture(e.pointerId)
    slide(e)
  }
  strip.onpointermove=e=>{ if (strip.hasPointerCapture(e.pointerId)) slide(e) }
  document.addEventListener('keydown',e=>{
    if (!running || e.metaKey || e.ctrlKey || e.altKey || $('dialog[open]') || e.target.matches?.('input,textarea,select')) return
    if (e.repeat && e.key.startsWith('Arrow')) return
    const keys = {arrowleft:position-1,arrowright:position+1,a:0,s:1,d:2}
    const dest=keys[e.key.toLowerCase()]
    if (!Number.isInteger(dest)) return
    e.preventDefault()
    move(dest)
  })
  function end(aborted=false) {
    cancelAnimationFrame(raf)
    clearTimeout(timer)
    running=false
    ball.getAnimations().forEach(a=>a.cancel())
    ring.hidden=true
    ball.setAttribute('hidden','')
    badge.textContent=''
    $('.spin').textContent=''
    button.textContent='再接六球'
    $('#next-game').hidden=aborted || best<4
    result.textContent=aborted ? '練習已暫停，可以重新開始。' :
      (best>=4?'破綻出現了——換月島上網前。':'再試一次，注意外旋球會多偏一區。')+
      '六球救起 '+saves+' 球，最高連救 '+best+' 球。'
  }
  function serve() {
    const {from,end:target,ms}=balls[index]
    const sign=Math.sign(target-from)
    badge.textContent=''
    $('.spin').textContent=sign ? (sign<0?'← 強烈左旋':'強烈左旋 →') : '正面重扣'
    $('.count').textContent=(index+1)+' / 6'
    place(ring,zoneX(from),358)
    ring.hidden=false
    ball.removeAttribute('hidden')
    place(ball,120,86)
    const start=performance.now()
    function fly(now) {
      const t=Math.max(0,Math.min(1,(now-start)/ms))
      // 先顯示預警，後段才加上旋轉偏移，落點判定跟畫面使用同一個目標。
      const p=Math.max(0,(t-.19)/.81)
      const bend=Math.max(0,(p-.54)/.46)
      const x=120+(zoneX(from)-120)*p + sign*180*bend*bend
      const y=86+272*p-96*p*(1-p)
      place(ball,x,y)
      ball.style.transform='translate(-50%,-50%) rotate('+(-500*p)+'deg) scale('+(1.4-p*.45)+')'
      if (bend>0) place(ring,zoneX(target),358)
      if (t<1) return raf=requestAnimationFrame(fly)
      const ok=position===target
      streak=ok?streak+1:0
      best=Math.max(streak,best)
      if (ok) saves++
      $('#calm').value=4-Math.min(4,best>=4?4:streak)
      $('#streak').textContent='連救 '+streak+' 球'
      badge.textContent=ok?'Nice Receive!':'落在'+zoneNames[target]
      badge.classList.toggle('lost',!ok)
      if (ok) sound.receive(streak)
      else sound.drop()
      if (!reduce.matches) {
        court.animate([{translate:'0 0'},{translate:'0 4px'},{translate:'0 -2px'},{translate:'0 0'}],155)
        badge.animate([{scale:1.4,opacity:0},{scale:1,opacity:1}],170)
        ball.animate([{translate:'0 0'},{translate:ok?'0 -115px':'0 20px',opacity:0}],{duration:385,fill:'forwards'})
      }
      timer=setTimeout(()=>{
        ball.getAnimations().forEach(a=>a.cancel())
        if (++index===6) end()
        else serve()
      },535)
    }
    raf=requestAnimationFrame(fly)
  }
  button.onclick=()=>{
    if (running) return end(true)
    if (court.getBoundingClientRect().bottom>innerHeight || court.getBoundingClientRect().top<80)
      court.scrollIntoView({block:'center'})
    ball.getAnimations().forEach(a=>a.cancel())
    sound.quiet()
    running=true
    move(1)
    balls=makeRally()
    index=streak=best=saves=0
    $('#calm').value=4
    $('#streak').textContent='連救 0 球'
    $('#next-game').hidden=true
    result.textContent=''
    button.textContent='停止練習'
    serve()
  }
  ring.hidden=true
  ball.setAttribute('hidden','')
  $('.count').textContent='0 / 6'
  document.addEventListener('visibilitychange',()=>{ if (running && document.hidden) end(true) })
  new IntersectionObserver(([e])=>{ if (!e.isIntersecting && running) end(true) }).observe(court)
}
function initTraining() {
  initBoard()
  initDefense()
}
