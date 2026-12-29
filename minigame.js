// 誤差單位一律是毫秒。負數為提早，正數為太晚。
function judge(route, error) {
  if (!['gap','line'].includes(route) || !Number.isFinite(error) || Math.abs(error) > 200) return 'miss'
  if (route === 'gap' && Math.abs(error) <= 90) return 'perfect'
  return 'touch'
}

function initGame(scene) {
  const root = $('#game')
  const court = $('.court')
  const panel = $('.panel')
  const ring = $('.target')
  const pictures = {}
  const key = 'still-frames.best.' + scene.id
  let best = null
  try { best = JSON.parse(localStorage.getItem(key)) } catch {}
  if (!Number.isInteger(best) || best<0 || best>90) best=null
  function showBest() {
    $('#best').textContent = '最佳誤差　' + (best === null ? '—' : best + ' ms')
  }
  showBest()
  // 固定使用原畫。先解碼再開錶，避免第一次玩時把下載時間算進反應。
  for (const n of [1,2,3,4,5,6,7,8,12]) {
    const img = new Image()
    img.src = scene.image(n)
    img.alt = ''
    img.hidden = n !== 5
    $('.frames').append(img)
    pictures[n] = img
  }
  let current = 5, phase = 'idle', route, expert, start, raf, round = 0
  let timer
  function frame(n) {
    pictures[current].hidden = true
    pictures[n].hidden = false
    current = n
    court.dataset.frame = n
  }
  function state(value) {
    phase = value
    court.dataset.phase = value
  }
  function reset() {
    sound.stopPulse()
    round++
    cancelAnimationFrame(raf)
    clearTimeout(timer)
    ring.hidden = true
    $('#retry').hidden = true
    route = null
    court.className = 'court'
    panel.hidden = false
    panel.innerHTML = '<button class="primary" data-play>上場守這一球</button>'
    state('idle')
    frame(5)
  }
  async function play(hard = false) {
    reset()
    const id = round
    sound.quiet()
    state('loading')
    $('#retry').hidden = false
    expert = hard
    court.focus({preventScroll:true})
    const box = court.getBoundingClientRect()
    if (box.top < 74 || box.bottom > innerHeight-50) root.scrollIntoView({block:'center'})
    panel.textContent = '準備上場…'
    try {
      await Promise.all(Object.values(pictures).map(img => img.decode()))
    } catch {
      if (id === round) reset()
      return
    }
    if (round !== id) return
    frame(1)
    state('reading')
    sound.heartbeat()
    panel.innerHTML = '<strong>這一球要怎麼守？ <output></output></strong><div><button data-route="gap"><kbd>1</kbd> 緊盯斜線・留出中央縫隙</button><button data-route="line"><kbd>2</kbd> 硬衝直線封死</button></div>'
    start = performance.now()
    raf = requestAnimationFrame(read)
  }
  function read() {
    const elapsed = performance.now() - start
    const next = elapsed < 400 ? 1 : elapsed < 800 ? 2 : 3
    if (current !== next) frame(next)
    if (route && elapsed >= 1160) {
      state('windup')
      frame(4)
      panel.textContent = expert ? '看準出手，0.3 秒後攔網' : '雙環重合時攔網'
      // 變化的是牛島出手前的等待時間，讀球後始終有 300 ms。
      timer = setTimeout(() => { raf = requestAnimationFrame(attack) }, 480 + Math.random()*430)
      return
    }
    if (elapsed >= 2200) return finish(null)
    if (!route) panel.querySelector('output').textContent = ((2200 - elapsed)/1000).toFixed(1) + ' s'
    raf = requestAnimationFrame(read)
  }
  function choose(value) {
    if (phase !== 'reading' || route || performance.now()-start > 2200) return
    route = value
    panel.textContent = value === 'gap' ? '留出中央縫隙' : '封死直線'
    court.focus({preventScroll:true})
  }
  function attack() {
    frame(5)
    state('timing')
    panel.hidden = true
    ring.hidden = expert
    start = performance.now()
    function shrink() {
      const elapsed = performance.now() - start
      ring.style.setProperty('--scale', Math.max(.12, 1 + 3 * (1 - elapsed/300)))
      if (elapsed > 650) return finish(null)
      raf = requestAnimationFrame(shrink)
    }
    shrink()
  }
  function block() {
    if (phase === 'timing') finish(Math.round(performance.now() - start - 300))
    else if (phase === 'windup') finish(null)
  }
  function finish(error) {
    cancelAnimationFrame(raf)
    clearTimeout(timer)
    const early = phase === 'windup'
    sound.stopPulse()
    state('replay')
    ring.hidden = true
    panel.hidden = true
    const result = error === null ? 'miss' : judge(route, error)
    const delta = '誤差 ' + (error >= 0 ? '+' : '') + error + 'ms'
    function resultPanel(title, message, action = '') {
      state('result')
      panel.hidden = false
      panel.innerHTML = `<strong>${title}</strong><p>${message}</p><div><button data-play>一鍵重來</button>${action}</div>`
      $('#retry').hidden = true
    }
    if (result === 'perfect') {
      if (best === null || Math.abs(error) < best) best = Math.abs(error)
      try { localStorage.setItem(key, best) } catch {}
      showBest()
      court.classList.add('impact')
      // 120 ms 衝擊幀 → 800 ms 觸球停格 → 俯拍 → 落地 → 握拳。
      const cuts = [
        [120, () => { court.classList.remove('impact'); frame(6) }],
        [800, () => { frame(7); sound.impact(); court.classList.add('shake') }],
        [300, () => frame(8)], [320, () => frame(12)],
        [340, () => resultPanel('完美封鎖 · Perfect Block', delta + ' · 31 : 29 拿下第二局',
          '<button data-hard>再挑戰無輔助環模式</button>')]
      ]
      function next() {
        if (!cuts.length) return
        const [ms, show] = cuts.shift()
        timer = setTimeout(() => { show(); next() }, ms)
      }
      next()
    } else if (result === 'touch') {
      frame(6)
      sound.receive(1)
      court.classList.add('touch')
      timer = setTimeout(() => resultPanel('有效觸球 · One Touch', delta + '<br>擦到指尖了！西谷在後排救起這一球，再讀一次節奏'), 370)
    } else {
      sound.drop()
      court.classList.add('miss')
      const reason = !route ? '還沒選好球路' : early ? '起跳得太早了' : error === null ? '沒趕上出手' :
        (error < 0 ? '早了 ' : '晚了 ') + Math.abs(error) + ' ms'
      timer = setTimeout(() => resultPanel('被牛島轟穿 · Miss', reason + '，這球太重了——再站上網前一次'), 300)
    }
  }
  function restart(hard) {
    play(hard)
  }
  panel.onclick = e => {
    const button = e.target.closest('button')
    if (!button) return
    if (button.dataset.route) choose(button.dataset.route)
    else restart(button.hasAttribute('data-hard'))
  }
  $('#retry').onclick = () => restart(false)
  court.onpointerdown = e => {
    if (e.button !== 0 || e.isPrimary===false || e.target.closest('button')) return
    block()
  }
  document.addEventListener('keydown', e => {
    if ($('dialog[open]') || e.target.matches?.('input,textarea,select') || e.altKey || e.metaKey || e.ctrlKey) return
    const rect = court.getBoundingClientRect()
    if (rect.bottom <= 0 || rect.top >= innerHeight) return
    if (document.activeElement !== court && (rect.top < -10 || rect.bottom > innerHeight+10)) return
    if (!e.repeat && phase === 'reading' && ['1','2'].includes(e.key)) choose(e.key === '1' ? 'gap' : 'line')
    if (e.code !== 'Space' || e.target.closest?.('a,button')) return
    e.preventDefault()
    if (e.repeat) return
    if (phase === 'idle' || phase === 'result') restart(false)
    else block()
  })
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting && !['result','idle'].includes(phase)) reset()
  }).observe(court)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !['result','idle'].includes(phase)) reset()
  })
  reset()
}
