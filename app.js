const $ = selector => document.querySelector(selector)
const pad = n => String(n).padStart(2, '0')
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
const scene = scenes.find(s => s.id === new URLSearchParams(location.search).get('scene')) || scenes[0]
const home = !!$('#hero')
const brand = '<a class="brand" href="./index.html"><b></b><span>Still Frames<small>那些讓我想重播的動漫瞬間</small></span></a>'
const links = '<a href="./archive.html">片刻收藏庫</a><a href="./making-of.html">傳功閣</a><a href="./index.html#night">星空留言</a>'
const speaker = '<button id="audio" aria-pressed="false" aria-label="開啟聲音"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3Z"/><path class="off" d="m16 10 5 5m-5 0 5-5"/><path class="on" d="M16 8q4 4 0 8m3-11q7 7 0 14"/></svg><span>開啟聲音</span></button>'
$('header').innerHTML = brand + '<nav id="menu">' + (home ? links.replace('./index.html#','#') : '<a href="./index.html">本篇</a>' + links) + '</nav>' +
  (home ? speaker : '') + '<button class="menu" aria-label="導覽選單" aria-expanded="false" aria-controls="menu"></button>'
$('footer').innerHTML = '<a href="./index.html">Still Frames · ys</a><nav>'+links+'</nav><a href="#top">回到頂端 ↑</a>'
function menu(open) {
  $('.menu').setAttribute('aria-expanded', open)
  $('header').classList.toggle('open', open)
}
$('.menu').onclick = () => menu(!$('header').classList.contains('open'))
document.addEventListener('click', e => { if (!e.target.closest('.menu')) menu(false) })
document.addEventListener('keydown', e => { if (e.key === 'Escape') menu(false) })

if ($('#catalog')) {
  $('#catalog').innerHTML = scenes.map(s => `
    <a href="./index.html?scene=${s.id}"><img src="${s.cover}" alt="${s.alt}">
      <div><small>#${s.number}　《${s.work}》${s.episode}</small>
      <h2>${s.title}</h2><p>${s.subtitle}</p><span>開始閱讀 ↗</span></div></a>`).join('')
}

if (home) {
  for (const [name, value] of Object.entries(scene.palette || {})) {
    document.documentElement.style.setProperty('--' + name, value)
  }
  renderStory()
  initQuotes()
  sound.init($('#audio'))
  if (scene.trainingAfter) initTraining()
  if (scene.gameAfter) initGame(scene)
  if (scene.ink) initInk(scene)
  initStars()
  initCinema()
}

function renderStory() {
  const {number, work, title, subtitle, episode, intro, cover, alt, score, match} = scene
  document.title = title + '—— ' + subtitle + '｜Still Frames · ys'
  $('.lens img').src = cover
  $('.lens img').alt = alt
  $('.hero-copy').innerHTML = `
    <div class="issue">SCENE ${number}<span></span>文・ys</div>
    <h1><strong>${title}</strong><span>—— ${subtitle}</span></h1>
    <div class="match">《${work}》${episode}<wbr>｜${match} <b>${score}</b></div>
    <p>${intro}</p>`
  scene.chapters.forEach(({title, shots}, i) => {
    const chapter = document.createElement('section')
    chapter.className = 'chapter'
    chapter.id = 'chapter-' + (i + 1)
    chapter.innerHTML = `<div class="stage">
      <div class="chapter-head"><small>章節 ${pad(i+1)}｜</small><h2>${title}</h2></div>
      <div class="panels">${shots.map(([n,alt,text,cut]) => `
        <figure data-cut="${cut || 'open'}">
          <div class="still"><img src="${scene.image(n)}" width="1920" height="1080" alt="${alt}"></div>
          <figcaption>${text}</figcaption>
        </figure>`).join('')}</div></div>`
    $('#story').append(chapter)
    if (scene.trainingAfter === i+1) $('#story').append($('#training'))
    if (scene.gameAfter === i+1) $('#story').append($('#game'))
    $('.reel').insertAdjacentHTML('beforeend', `<a href="#${chapter.id}" aria-label="章節 ${pad(i+1)} ${title}">
      <img src="${scene.image(shots[0][0])}" alt=""><span>${pad(i+1)}</span></a>`)
  })
  if (!scene.trainingAfter) $('#training').hidden = true
  if (!scene.gameAfter) $('#game').hidden = true
  if (!scene.ink) $('#ink').hidden = true
}

function initQuotes() {
  let index = 0
  function turn(step) {
    index = (index + step + quotes.length) % quotes.length
    const [en, author, zh] = quotes[index]
    $('blockquote').innerHTML = `<i lang="en">“${en}”</i><p>${zh}</p><cite>— ${author}</cite>`
    $('.paging output').textContent = pad(index+1) + ' / ' + pad(quotes.length)
    if (step) sound.page()
    if (step && !reduce.matches) $('blockquote').animate([{opacity:0, transform:'translateY(8px)'}, {opacity:1, transform:'none'}], 480)
  }
  $('.paging button').onclick = () => turn(-1)
  $('.paging button:last-child').onclick = () => turn(1)
  turn(0)
}

// 本機內容先排好，再非同步載入動態分鏡。任一支 CDN 失敗都保留完整漫畫。
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = src
    script.onload = resolve
    script.onerror = reject
    document.head.append(script)
  })
}
async function initCinema() {
  const hero = $('#hero')
  hero.onpointermove = e => {
    if (reduce.matches || e.pointerType !== 'mouse') return
    hero.style.setProperty('--dx', (e.clientX / innerWidth - .5) * 16 + 'px')
    hero.style.setProperty('--dy', (e.clientY / innerHeight - .5) * 12 + 'px')
  }
  function updateHeader() {
    $('header').classList.toggle('scrolled', scrollY > 55)
    $('header').classList.toggle('light', $('#ink').getBoundingClientRect().top < 42 &&
      $('.quotes').getBoundingClientRect().bottom > 42)
    if (!reduce.matches) hero.style.setProperty('--zoom', 1 + Math.min(1, scrollY / hero.offsetHeight) * .26)
  }
  let lastChapter
  const watcher = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting || lastChapter === entry.target) continue
      lastChapter = entry.target
      sound.page()
    }
  }, {rootMargin:'-15% 0px -15% 0px'})
  document.querySelectorAll('.chapter').forEach(el => watcher.observe(el))
  updateHeader()
  addEventListener('scroll', updateHeader, {passive:true})
  if (!navigator.onLine) return
  try {
    await loadScript('https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js')
    await loadScript('https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/ScrollTrigger.min.js')
  } catch { return }
  if (!window.gsap || !window.ScrollTrigger) return
  gsap.registerPlugin(ScrollTrigger)
  gsap.matchMedia().add('(min-width: 960px) and (min-height: 610px) and (prefers-reduced-motion: no-preference)', () => {
    const chapters = [...document.querySelectorAll('.chapter')]
    // 一次切換全部舞台的高度，再量 pin 的位置。
    chapters.forEach(el => el.classList.add('cinema'))
    chapters.forEach(pinChapter)
    ScrollTrigger.refresh()
    const target = document.getElementById(location.hash.slice(1))
    if (target && scrollY > 0) target.scrollIntoView()
    return () => chapters.forEach(el => el.classList.remove('cinema'))
  })
}

function pinChapter(chapter) {
  const stage = chapter.querySelector('.stage')
  const frames = [...stage.querySelectorAll('figure')]
  const tl = gsap.timeline({defaults:{ease:'none'}, scrollTrigger:{
    trigger:stage, start:'top top', end:() => '+=' + innerHeight * (frames.length - .38),
    pin:true, scrub:.35, anticipatePin:1, invalidateOnRefresh:true
  }})
  // 一格佔一個時間單位，先切圖再留足閱讀距離。反向捲動時同一條時間軸倒放。
  frames.forEach((frame,i) => {
    const still = frame.querySelector('.still')
    const caption = frame.querySelector('figcaption')
    const cut = frame.dataset.cut
    if (i) {
      const prev = frames[i-1]
      const start = i - .18
      tl.to(prev.querySelector('figcaption'), {autoAlpha:0, y:-10, duration:.11}, start-.08)
      tl.fromTo(caption, {autoAlpha:0, y:12}, {autoAlpha:1, y:0, duration:.17}, start+.04)
      if (cut === 'cut') {
        tl.fromTo(still, {autoAlpha:0}, {autoAlpha:1, duration:.018}, start)
        tl.fromTo(still, {filter:'contrast(2) grayscale(1)'}, {filter:'contrast(1) grayscale(0)', duration:.09}, start)
      } else {
        const crop = cut === 'wide' ? 'inset(50% 0% 50% 0%)' :
          cut === 'pair' ? 'polygon(0% 0%,0% 0%,0% 100%,0% 100%)' :
          'polygon(100% 0%,100% 0%,100% 100%,100% 100%)'
        const split = cut === 'pair' ? 'polygon(0% 0%,58% 0%,47% 100%,0% 100%)' :
          'polygon(49% 0%,100% 0%,100% 100%,38% 100%)'
        const full = cut === 'wide' ? 'inset(0% 0% 0% 0%)' : 'polygon(0% 0%,100% 0%,100% 100%,0% 100%)'
        if (cut === 'wide') tl.fromTo(still, {clipPath:crop}, {clipPath:full, duration:.24}, start)
        else {
          tl.fromTo(still, {clipPath:crop}, {clipPath:split, duration:.15}, start)
          tl.to(still, {clipPath:full, duration:.22}, start+.35)
        }
      }
    }
    tl.fromTo(frame.querySelector('img'), {scale:1.01}, {scale:1.085, xPercent:i%2 ? -1.8 : 1.8, duration:1.04}, Math.max(0,i-.18))
  })
}
