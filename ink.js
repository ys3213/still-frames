// 灰階拉伸 → Sobel 描邊 → 旋轉 45 度的網屏。只在換圖時處理像素。
function printInk(ctx, image) {
  const {width:w, height:h} = ctx.canvas
  ctx.drawImage(image, 0, 0, w, h)
  const pixels = ctx.getImageData(0, 0, w, h)
  const rgba = pixels.data
  const gray = new Uint8ClampedArray(w*h)
  for (let i=0; i<gray.length; i++) {
    const p = i*4
    const luma = rgba[p]*.299 + rgba[p+1]*.587 + rgba[p+2]*.114
    gray[i] = (luma-18)*1.23
  }
  // 兩道斜向週期波交疊。以亮度決定每個網點吃墨的面積。
  const period = Math.PI*2/12
  const wave = Float32Array.from({length:w+2*h}, (_,i) => Math.cos(i*period))
  for (let y=0; y<h; y++) {
    for (let x=0; x<w; x++) {
      const i = y*w+x
      const a = Math.max(1,Math.min(h-2,y))*w+Math.max(1,Math.min(w-2,x))
      const dx = gray[a-w+1]+2*gray[a+1]+gray[a+w+1] - gray[a-w-1]-2*gray[a-1]-gray[a+w-1]
      const dy = gray[a+w-1]+2*gray[a+w]+gray[a+w+1] - gray[a-w-1]-2*gray[a-w]-gray[a-w+1]
      const edge = Math.sqrt(dx*dx + dy*dy)
      const screen = 117 + 54*(wave[x+y] + wave[x-y+h])
      const paper = Math.max(0, Math.min(1, (gray[i]-screen)/18+.5))
      const value = 16 + 234*paper*Math.max(0,Math.min(1,(179-edge)/104))
      rgba[4*i] = rgba[4*i+1] = rgba[4*i+2] = value
    }
  }
  ctx.putImageData(pixels,0,0)
}

function initInk(scene) {
  const image = $('.wipe img')
  const canvas = $('.wipe canvas')
  const slider = $('.wipe input')
  const ctx = canvas.getContext('2d',{willReadFrequently:true})
  canvas.width = 1600
  canvas.height = 900
  let last=performance.now(), previous=+slider.value
  slider.oninput = () => {
    $('.wipe').style.setProperty('--split', slider.value + '%')
    const now=performance.now()
    if (+slider.value!==previous) sound.pencil(Math.abs(slider.value-previous)/Math.max(1,now-last))
    previous=+slider.value
    last=now
  }
  let version = 0
  async function select(n, alt, button) {
    const request = ++version
    const source = new Image()
    source.src = scene.image(n)
    await source.decode()
    if (request !== version) return
    image.alt = alt
    image.src = source.src
    try {
      printInk(ctx, source)
    } catch {
      // file:// 可能封鎖 Canvas 像素讀取，保留可拖曳的黑白對照。
      canvas.hidden = true
      $('.wipe').classList.add('mono')
    }
    for (const item of $('.tabs').children) item.setAttribute('aria-pressed', item === button)
  }
  for (const [n, name] of scene.ink) {
    const button = document.createElement('button')
    button.textContent = name
    button.onclick = () => select(n, name, button)
    $('.tabs').append(button)
  }
  $('.tabs button').click()
}
