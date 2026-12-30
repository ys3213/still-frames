function excerpt(star, length) {
  const text = Array.from((star.excerpt || star.message).replace(/\s+/g,' '))
  return text.slice(0,length).join('') + (text.length > length ? '…' : '')
}

// 主星位置固定。新星從隨機候選中取離鄰居最遠的位置，重訪時保留座標。
const positions = {
  seed0:[.46,.39], seed3:[.75,.68], seed4:[.21,.73], seed7:[.16,.22], seed8:[.81,.18]
}
const hints = {seed0:'世界很大', seed3:'重看還是會心動', seed4:'跑了五圈還沒聊完'}
function newPosition(points) {
  let best, max = -1
  for (let i=0; i<120; i++) {
    const x = .07 + Math.random()*.86, y = .09 + Math.random()*.82
    const distance = Math.min(...points.map(([px,py]) => Math.hypot(x-px,y-py)))
    if (distance > max) { best = [x,y]; max = distance }
  }
  return best
}
function line(ctx, points, color, width) {
  if (points.length < 2) return
  ctx.beginPath()
  for (const p of points) ctx.lineTo(p.x,p.y)
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.stroke()
}
function glow(ctx,x,y,r,color) {
  const light = ctx.createRadialGradient(x,y,0,x,y,r)
  light.addColorStop(0,color+'b0')
  light.addColorStop(.24,color+'35')
  light.addColorStop(1,color+'00')
  ctx.fillStyle = light
  ctx.fillRect(x-r,y-r,2*r,2*r)
}
function shine(ctx, x, y, r, color) {
  glow(ctx,x,y,r*3.1,color)
  ctx.save()
  ctx.translate(x,y)
  ctx.fillStyle = color
  for (let i=0; i<8; i++) {
    const long = i%2 === 0 ? r : r*.46
    ctx.beginPath()
    ctx.moveTo(-r*.14,0)
    ctx.quadraticCurveTo(0,-r*.26,0,-long)
    ctx.quadraticCurveTo(0,-r*.26,r*.14,0)
    ctx.fill()
    ctx.rotate(Math.PI/4)
  }
  ctx.beginPath()
  ctx.arc(0,0,r*.15,0,Math.PI*2)
  ctx.fillStyle = '#fffdf4'
  ctx.fill()
  ctx.restore()
}
function postcard(stars, points, w, h) {
  const canvas = document.createElement('canvas')
  canvas.width = 2400
  canvas.height = 1600
  const ctx = canvas.getContext('2d')
  const bg = ctx.createLinearGradient(0,0,2200,1600)
  bg.addColorStop(0,'#1c2a40')
  bg.addColorStop(1,'#070b14')
  ctx.fillStyle = bg
  ctx.fillRect(0,0,2400,1600)
  for (let i=0;i<4200;i++) {
    ctx.fillStyle = 'rgba(251,243,218,' + Math.random()*.68 + ')'
    const s = Math.random()*2.8
    ctx.fillRect(Math.random()*2400,Math.random()*1600,s,s)
  }
  const path = points.map(p => ({x:170+2060*p.x/w,y:180+880*p.y/h}))
  line(ctx,path,'#f6e1a89c',2.5)
  ctx.font = 'italic 64px "Cormorant Garamond", Georgia, serif'
  ctx.fillStyle = '#fff7df'
  ctx.fillText('A Sky Full of Small Joys',130,135)
  path.forEach(({x,y},i) => {
    const star = stars[i]
    const color = colors[star.kind][1]
    shine(ctx,x,y,46,color)
    ctx.font = '26px "JetBrains Mono", monospace'
    ctx.fillStyle = color
    ctx.fillText(pad(i+1),x+32,y-23)
    const col = 135+(i%2)*1110, row = 1140+Math.floor(i/2)*94
    ctx.fillText(pad(i+1),col,row)
    ctx.font = '38px "Noto Serif TC", "Songti TC", serif'
    ctx.fillText(excerpt(star,22),col+72,row,960)
  })
  line(ctx,[{x:140,y:1410},{x:2260,y:1410}],'#ffffff55',1)
  ctx.font = 'italic 55px "Cormorant Garamond", Georgia, serif'
  ctx.fillStyle = '#fff7df'
  ctx.fillText('Still Frames · ys',140,1515)
  return canvas
}

// 優先保留原座標。重疊時從等距格點選最接近的空位，星數增加才往下延展。
function skyLayout(coords,w) {
  const margin=28, gap=64
  const cols=Math.max(1,Math.floor((w-2*margin)/gap)+1)
  const visitors=coords.length-seeds.length
  let height=Math.ceil(Math.max(490,Math.min(720,w*.46),Math.ceil(visitors/cols)*gap))
  while (true) {
    const fixed=coords.slice(0,seeds.length).map(([u,v])=>[u*w,v*height])
    const free=(x,y,placed)=>x>=26 && x<=w-26 && y>=26 && y<=height-26 &&
      placed.every(([a,b],i)=>Math.hypot(x-a,y-b)>=56 &&
        (!hints[seeds[i]?.id] || Math.abs(x-a)>91 || Math.abs(y-b-34)>33))
    const slots=[]
    const rows=Math.floor((height-2*margin)/gap)+1
    for (let r=0;r<rows;r++) for (let c=0;c<cols;c++) {
      const x=margin+c*(w-2*margin)/Math.max(1,cols-1)
      const y=margin+r*(height-2*margin)/(rows-1)
      if (free(x,y,fixed)) slots.push([x,y])
    }
    if (slots.length<visitors) {height+=gap; continue}
    const placed=[...fixed]
    for (const [u,v] of coords.slice(seeds.length)) {
      const x=u*w, y=v*height
      // 如果有足夠的備用格位，直接採用原本的不規則座標。
      if (free(x,y,placed)) {
        const rest=slots.filter(([a,b])=>Math.hypot(x-a,y-b)>=56)
        if (rest.length>=coords.length-placed.length-1) {
          placed.push([x,y])
          slots.splice(0,slots.length,...rest)
          continue
        }
      }
      let best=0, distance=Infinity
      slots.forEach(([a,b],i)=>{
        const d=(x-a)**2+(y-b)**2
        if (d<distance) {best=i; distance=d}
      })
      placed.push(slots.splice(best,1)[0])
    }
    return {height,placed}
  }
}

async function initStars() {
  const sky = $('#sky'), canvas = $('#sky canvas'), ctx = canvas.getContext('2d')
  const lights = $('#lights'), letter = $('#letter'), compose = $('#compose')
  const form = $('#compose form')
  let stars = await STAR_STORE.list()
  const coords = []
  function setCoords() {
    coords.length=0
    for (const star of stars) coords.push(positions[star.id] || star.position || newPosition(coords))
  }
  setCoords()
  let w, h, points, active = -1, linking = false, chosen = []
  let sounding = -1
  let meteor = null, nextMeteor = 0, running = false, animation, last = 0, noticeTimer
  const mouse = {x:-999, y:-999}
  const dust = Array.from({length:1250}, (_,i) => ({
    u:Math.random(), v:Math.random(), depth:i%3+1, phase:Math.random()*6.28
  }))
  function notice(text) {
    clearTimeout(noticeTimer)
    $('#notice').textContent = text
    noticeTimer = setTimeout(() => { $('#notice').textContent = '' }, 3500)
  }
  function layout() {
    w = Math.max(100,sky.clientWidth)
    const grid=skyLayout(coords,w)
    h=grid.height
    sky.style.height=h+'px'
    const scale=Math.min(devicePixelRatio,2)
    canvas.width=w*scale
    canvas.height=h*scale
    ctx.scale(scale,scale)
    points=grid.placed.map(([x,y],i)=>{
      const button=lights.children[i]
      button.style.left=x+'px'
      button.style.top=y+'px'
      return {x,y,baseX:x,baseY:y}
    })
    draw(performance.now())
  }
  function createStar(star,i) {
    const button = document.createElement('button')
    button.setAttribute('aria-label', '讀取 ' + star.author + ' 的故事')
    if (hints[star.id]) {
      const hint = document.createElement('span')
      hint.textContent = hints[star.id]
      button.append(hint)
    }
    button.onpointerenter = e => {
      if (e.pointerType==='mouse') sound.star(stars[i],true)
    }
    button.onclick = () => {
      sound.stopSequence()
      meteor = null
      if (!linking) return read(i)
      if (chosen.includes(i)) chosen = chosen.filter(n => n!==i)
      else if (chosen.length < 5) chosen.push(i)
      else return notice('已連滿五顆，點選其中一顆可以取消。')
      update()
    }
    lights.append(button)
  }
  function draw(time) {
    ctx.clearRect(0,0,w,h)
    const t = reduce.matches ? 0 : time/1000
    ctx.globalAlpha = .09 + .25*(1-Math.exp(-(stars.length-seeds.length)/20))
    glow(ctx,w*.43,h*.53,w*.55,'#d7bc8c')
    ctx.globalAlpha = 1
    const hover = mouse.x>=0 && !reduce.matches
    const dx = hover ? mouse.x/w-.5 : 0, dy = hover ? mouse.y/h-.5 : 0
    ctx.fillStyle = '#f6f3e9'
    for (const {u,v,depth,phase} of dust) {
      const size = depth*.48
      ctx.globalAlpha = (.34+.22*Math.sin(t*.85+phase))*depth/2.2
      ctx.fillRect(u*w+dx*depth*8,v*h+dy*depth*7,size,size)
    }
    ctx.globalAlpha = 1
    points.forEach((p,i) => {
      const vx = mouse.x-p.baseX, vy = mouse.y-p.baseY
      const near = hover ? Math.max(0,1-Math.hypot(vx,vy)/185) : 0
      p.x += (p.baseX + vx*near*.22-p.x)*.16
      p.y += (p.baseY + vy*near*.22-p.y)*.16
      if (near) line(ctx,[p,mouse],'rgba(246,225,168,' + near*.45 + ')',.8)
    })
    line(ctx,chosen.map(i=>points[i]),'#f6e1a89c',1.1)
    points.forEach(({x,y},i) => {
      if (meteor?.fresh && meteor.index===i) return
      const hot = chosen.includes(i) || active===i || Math.hypot(mouse.x-x,mouse.y-y)<23
      const size = (i===0 ? 20 : 10+i%4) * (hot ? 1.6 : 1) * (1+.12*Math.sin(t*1.5+i*7))
      if (i===sounding) {
        glow(ctx,x,y,92,colors[stars[i].kind][1])
        shine(ctx,x,y,38,'#fff9d6')
      } else shine(ctx,x,y,size,colors[stars[i].kind][1])
    })
    if (!reduce.matches && !meteor && time > nextMeteor) {
      meteor = {start:time,x:Math.random()*w*.8,y:h*.25+Math.random()*h*.55}
      nextMeteor = time+8000+Math.random()*9000
    }
    if (!meteor) return
    const progress = reduce.matches ? 1 : Math.min(1,(time-meteor.start)/780)
    const target = points[meteor.index] || meteor
    const direction = target.x > w*.65 ? -1 : 1
    const dist = (1-progress)*Math.min(w*.6,520)
    const x = target.x+direction*dist, y = target.y-dist*.62
    const trail = ctx.createLinearGradient(x,y,x+direction*154,y-96)
    trail.addColorStop(0,'#fff3cd')
    trail.addColorStop(1,'#fff3cd00')
    line(ctx,[{x,y},{x:x+direction*154,y:y-96}],trail,1.4)
    glow(ctx,x,y,14,'#fff4d8')
    if (progress >= 1) {
      const {index} = meteor
      meteor = null
      if (index !== undefined) read(index)
    }
  }
  function loop(time) {
    if (time-last >= 30) { draw(time); last = time }
    if (running && !reduce.matches) animation = requestAnimationFrame(loop)
  }
  function refresh() {
    cancelAnimationFrame(animation)
    if (running) {
      nextMeteor = performance.now()+4500
      loop(performance.now())
    }
  }
  function update() {
    $('#selection').hidden = !linking
    $('#selection span').textContent = '選 3–5 顆星　已選 ' + chosen.length + ' 顆'
    $('#melody').disabled = chosen.length < 3
    $('#download').disabled = chosen.length < 3
    $('#connect').setAttribute('aria-pressed',linking)
    $('#connect').textContent = linking ? '結束連線' : '連出專屬星座'
    Array.from(lights.children).forEach((b,i) => {
      b.setAttribute('aria-pressed', chosen.includes(i) || active === i)
    })
    draw(performance.now())
  }
  function showCard(star) {
    letter.hidden=false
    $('#own-star').hidden=!star.editable
    $('#star-kind').value=star.kind
    $('#letter h3').textContent=star.author+'　／　'+colors[star.kind][0]+(star.local?'（僅此裝置）':'')
    $('#letter p').textContent=star.message
    $('#resonate').disabled=star.liked
    $('#resonate').textContent=(star.liked?'已點亮 ✦　':'點亮共鳴 ✦　')+star.likes
    letter.style.setProperty('--star',colors[star.kind][1])
  }
  function read(i) {
    active=i
    sound.star(stars[i])
    showCard(stars[i])
    update()
    letter.scrollIntoView({block:'nearest',behavior:reduce.matches ? 'instant' : 'smooth'})
  }

  // 快照抵達時依照文件 ID 重找索引，避免其他人刪除留言後，連線或故事跳到隔壁。
  let waitingFor=null, editing=null
  function sync(next) {
    const index=new Map(next.map((s,i)=>[s.id,i]))
    const move=i=>index.get(stars[i]?.id)??-1
    const moved=next.length!==stars.length || next.some((s,i)=>s.id!==stars[i].id ||
      String(s.position)!==String(stars[i].position) || s.author!==stars[i].author)
    const selected=chosen.map(move).filter(i=>i>=0)
    if (selected.length!==chosen.length) sound.stopSequence()
    active=move(active)
    sounding=move(sounding)
    chosen=selected
    if (meteor?.index!==undefined) {
      meteor.index=move(meteor.index)
      if (meteor.index<0) meteor=null
    }
    stars=next
    if (moved) {
      setCoords()
      lights.replaceChildren()
      stars.forEach(createStar)
      layout()
    }
    if (active>=0) showCard(stars[active])
    else letter.hidden=true
    if (waitingFor && index.has(waitingFor)) {
      const i=index.get(waitingFor)
      waitingFor=null
      shoot(i,true)
    } else update()
  }
  function clear() {
    sound.stopSequence()
    meteor = null
    active = -1
    chosen = []
    letter.hidden = true
    linking = false
  }
  function shoot(index,fresh=false) {
    clear()
    meteor = {index,fresh,start:performance.now()}
    lights.children[index].scrollIntoView({block:'center'})
    lights.children[index].focus({preventScroll:true})
    update()
  }
  $('#letter .close').onclick = () => {
    lights.children[active].focus()
    clear()
    update()
  }
  const kindMenu=$('#star-kind')
  const colorNames=['暖金','夕杏','霧粉','淺藍','月荷','淡紫']
  colors.forEach(([name],i)=>kindMenu.add(new Option(name+' · '+colorNames[i],i)))
  function failure(error) {
    if (error.code==='permission-denied') return '這次變更未獲授權，請確認是否使用原來的瀏覽器。'
    return STAR_STORE.mode==='cache' ? '目前無法連上共享夜空，請稍後再試。' : '變更沒有送出，請稍後再試。'
  }
  kindMenu.onchange=async()=>{
    const star=stars[active], kind=Number(kindMenu.value)
    if (!star?.editable || !colors[kind] || kind===star.kind) return
    kindMenu.disabled=true
    try {
      await STAR_STORE.changeKind(star.id,kind)
      if (stars[active]?.id===star.id) sound.star({...star,kind})
    } catch (error) {
      if (stars[active]?.id===star.id) kindMenu.value=star.kind
      notice(failure(error))
    } finally {kindMenu.disabled=false}
  }
  $('#remove-star').onclick=async()=>{
    const star=stars[active]
    if (!star?.editable || !confirm('要刪除這顆星和它的故事嗎？刪除後就無法復原。')) return
    $('#remove-star').disabled=true
    try {
      await STAR_STORE.remove(star.id)
      if (active<0) $('#add').focus({preventScroll:true})
      notice('已刪除這顆星。')
    } catch (error) {notice(failure(error))}
    finally {$('#remove-star').disabled=false}
  }
  $('#resonate').onclick=async()=>{
    const star=stars[active]
    if (!star || star.liked) return
    try {await STAR_STORE.star(star.id)}
    catch (error) {notice(failure(error))}
  }
  $('#connect').onclick = () => {
    const start = !linking
    clear()
    linking = start
    update()
  }
  $('#random').onclick = () => {
    const others = stars.map((_,i)=>i).filter(i=>i!==active && !stars[i].editable && !stars[i].local)
    shoot(others[Math.floor(Math.random()*others.length)])
  }
  $('#melody').onclick = () => {
    sound.playSequence(chosen.map(i=>stars[i]), index=>{
      sounding = index<0 ? -1 : chosen[index]
      if (reduce.matches) draw(performance.now())
    })
  }
  $('#download').onclick = () => {
    const card = postcard(chosen.map(i=>stars[i]),chosen.map(i=>points[i]),w,h)
    card.toBlob(blob => {
      const link = document.createElement('a')
      link.download = 'Still-Frames.png'
      link.href = URL.createObjectURL(blob)
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    })
  }
  $('#compose fieldset').insertAdjacentHTML('beforeend',colors.map(([name,c],i)=>
    `<label style="--star:${c}"><input type="radio" name="kind" value="${i}" ${i===0?'checked':''}>${colorNames[i]}<small>${name}</small></label>`).join(''))
  const submit=form.querySelector('[type=submit]')
  const status=$('#story-status')
  function openForm(star) {
    editing=star?.id||null
    form.reset()
    $('#write').textContent=editing?'編輯內容':'寫下我的故事'
    form.elements.author.closest('label').hidden=!!editing
    form.querySelector('fieldset').hidden=!!editing
    form.elements.message.value=star?.message||''
    submit.textContent=editing?'儲存變更':'送往公開夜空 ↗'
    status.hidden=true
    compose.showModal()
    form.elements.message.focus()
  }
  $('#edit-star').onclick=()=>{
    if (stars[active]?.editable) openForm(stars[active])
  }
  $('#add').onclick=()=>openForm()
  $('#compose .close').onclick=()=>compose.close()
  form.onsubmit=async e=>{
    e.preventDefault()
    const message=form.elements.message.value.trim()
    if (!message || submit.disabled) return form.elements.message.focus()
    const id=editing
    submit.disabled=true
    status.hidden=false
    status.textContent='正在儲存…'
    try {
      if (id) {
        await STAR_STORE.edit(id,message)
        notice('已更新故事。')
      } else {
        waitingFor=await STAR_STORE.add({author:form.elements.author.value.trim()||'匿名',
          message,kind:Number(form.elements.kind.value),position:newPosition(coords)})
        // 寫入確認與即時快照可能以不同順序抵達。
        const i=stars.findIndex(s=>s.id===waitingFor)
        if (i>=0) {waitingFor=null; shoot(i,true)}
        notice('你的星星已經亮起來了。')
      }
      if (compose.open && editing===id) compose.close()
    } catch (error) {
      status.textContent=failure(error)
    } finally {submit.disabled=false}
  }
  stars.forEach(createStar)
  layout()
  STAR_STORE.subscribe(sync)
  sky.onpointermove = e => {
    const rect = sky.getBoundingClientRect()
    mouse.x = e.clientX-rect.left
    mouse.y = e.clientY-rect.top
  }
  sky.onpointerleave = () => { mouse.x = -999 }
  // 等瀏覽器送完本輪縮放通知再寫入高度，避免觸發觀察器的循環警告。
  let resizeFrame
  new ResizeObserver(() => {
    if (sky.clientWidth === w) return
    cancelAnimationFrame(resizeFrame)
    resizeFrame=requestAnimationFrame(layout)
  }).observe(sky)
  new IntersectionObserver(([entry]) => { running=entry.isIntersecting; refresh() }).observe(sky)
  reduce.addEventListener('change',refresh)
}
