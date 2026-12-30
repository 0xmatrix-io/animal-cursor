// 每张图集有八行，朝向从正右开始顺时针排列。每行是一轮动作。
const arena = document.querySelector('main');
const cat = arena.querySelector('canvas');
const ctx = cat.getContext('2d');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

function sheet(file) {
  const image = new Image();
  image.src = file;
  return image;
}

const idle = sheet('idle.png');
const walk = sheet('walk.png');
let size, x, y, targetX, targetY;
let direction = 3, stride = 0, walking = false, previous = 0;
let lastFrame = -1;

function resize() {
  size = cat.offsetWidth;
  x = targetX = arena.clientWidth / 2;
  y = targetY = arena.clientHeight / 2 - Math.min(size * .32, 54);
  lastFrame = -1;
  arena.classList.remove('moving');
}

function follow(px, py) {
  arena.classList.add('moving');
  const border = size * .45;
  targetX = Math.max(border, Math.min(arena.clientWidth - border, px));
  targetY = Math.max(border, Math.min(arena.clientHeight - border, py));
}

function update(time) {
  const dt = Math.min(.05, (time - previous) / 1000);
  previous = time;
  const dx = targetX - x, dy = targetY - y;
  const distance = Math.hypot(dx, dy);

  // 起步与停步留少许余量，避免鼠标在附近轻动时来回换脚。
  walking = distance > size * (walking ? .36 : .44) + .01;
  if (walking) {
    direction = (Math.round(Math.atan2(dy, dx) * 4 / Math.PI) + 8) % 8;
    const remaining = distance - size * .36;
    const step = reduced.matches ? remaining : Math.min(remaining, size * 1.7 * dt, (remaining * 5 + size * .5) * dt);
    x += dx * step / distance;
    y += dy * step / distance;
    stride = (stride + step / (size * .65)) % 1;
  }
  const moving = walking && !reduced.matches;
  const phase = reduced.matches ? 0 : moving ? stride : time / 2000 % 1;
  const column = Math.floor(phase * 16);
  const frame = (moving ? 128 : 0) + 16 * direction + column;
  if (frame !== lastFrame) {
    ctx.clearRect(0, 0, 160, 160);
    ctx.drawImage(moving ? walk : idle, column * 160, direction * 160, 160, 160, 0, 0, 160, 160);
  }
  if (walking || lastFrame === -1) {
    cat.style.transform = 'translate(' + (x - size / 2) + 'px,' + (y - size / 2) + 'px)';
  }
  lastFrame = frame;
  requestAnimationFrame(update);
}

Promise.all([idle.decode(), walk.decode()]).then(() => {
  resize();
  window.addEventListener('resize', resize);
  arena.addEventListener('pointerdown', event => follow(event.clientX, event.clientY));
  arena.addEventListener('pointermove', event => follow(event.clientX, event.clientY));
  window.addEventListener('keydown', event => {
    const deltas = {ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1]};
    if (!Object.hasOwn(deltas, event.key)) return;
    event.preventDefault();
    const [dx,dy] = deltas[event.key];
    follow(targetX + dx * size, targetY + dy * size);
  });
  requestAnimationFrame(update);
}).catch(() => {
  arena.querySelector('p').textContent = '请确认两张 PNG 图集都与网页放在同一目录。';
});
