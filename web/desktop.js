(() => {
  const paper = `<svg viewBox="0 0 44 56" aria-hidden="true">
    <path d="M2 .5H29L43.5 15V54Q43.5 55.5 42 55.5H2Q.5 55.5 .5 54V2Q.5 .5 2 .5Z" fill="white" stroke="#c1c1c1"/>
    <path d="M29 1V13Q29 15 31 15H43" fill="#e6e6e6" stroke="#ccc" stroke-linejoin="round"/>
    <path d="M7.5 21H36.5M7.5 25H34M7.5 29H36.5M7.5 33H28" stroke="#c4c4c4" stroke-width="1.6" stroke-linecap="round"/>
    <text x="22" y="48" fill="#999" text-anchor="middle" style="font:600 9px Arial,sans-serif">TXT</text></svg>`;
  const labels = ['红色', '橙色', '黄色', '绿色', '蓝色', '紫色', '灰色'];
  const colors = ['#ff5b54', '#ff9e25', '#ffcf24', '#31ce56', '#1283fa', '#ad67db', '#98989e'];
  const exampleName = dog => dog ? 'bark.txt' : 'meow.txt';
  const note = dog => dog
    ? '汪，来陪我玩吧！\n\n拖动毛线球，我会趴低身子邀你玩。\n轻轻摇动鼠标，我会追着尾巴转圈。\n上滚让我坐立，下滚我会低头嗅地。\n按 + / - 调整狗叫音量。'
    : '喵，来陪我玩吧！\n\n拖动毛线球，我会追着跑。\n轻轻摇一摇，再试试猛摇！\n按 + / - 调整猫叫音量。';
  const element = (type, cls, parent, value) => {
    const n = document.createElement(type);
    if (cls) n.className = 'fs-' + cls;
    if (value !== undefined) n.textContent = value;
    parent.append(n);
    return n;
  };

  window.setupFiles = function (host, dog = false) {
    if (!host || host.hasAttribute('data-ready')) return;
    host.dataset.ready = 'true';
    const items = new Set();
    const menu = element('div', 'menu', host);
    const undo = element('button', 'undo', host, '撤销移除');
    menu.hidden = undo.hidden = true;
    menu.setAttribute('aria-label', '文件操作');
    menu.setAttribute('role', 'group');
    let active, panel, editor, lastRemoved, undoTimer;

    // All coordinates are relative to the play area, even when the page resizes.
    function place(node, x, y) {
      const maxX = Math.max(0, host.clientWidth - node.offsetWidth);
      const maxY = Math.max(0, host.clientHeight - node.offsetHeight);
      node.style.left = Math.round(Math.max(0, Math.min(x, maxX))) + 'px';
      node.style.top = Math.round(Math.max(0, Math.min(y, maxY))) + 'px';
    }
    function layout() {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      for (const f of items) {
        const {node, pos} = f;
        place(node, pos ? pos.x * w : w * .97 - node.offsetWidth, pos ? pos.y * h : h * .04);
      }
      if (panel) {
        const node = panel.node, pos = panel.pos;
        if (node.classList.contains('fs-zoom')) place(node, w * .02, h * .02);
        else place(node, pos ? w * pos.x : (w - node.offsetWidth) / 2,
          pos ? h * pos.y : (h - node.offsetHeight) / 2);
      }
      if (!menu.hidden) place(menu, menu.offsetLeft, menu.offsetTop);
    }
    new ResizeObserver(layout).observe(host);
    function select(file) {
      if (editor && editor.file !== file) editor.input.blur();
      active?.node.classList.remove('fs-selected');
      active = file;
      active?.node.classList.add('fs-selected');
      menu.hidden = true;
    }
    document.addEventListener('pointerdown', e => {
      if (menu.contains(e.target)) return;
      if (!host.contains(e.target) || !e.target.closest('.fs-item')) select(null);
    }, true);

    function drag(handle, target, file) {
      let gesture, hold;
      const cancel = () => {
        clearTimeout(hold);
        gesture = null;
      };
      handle.addEventListener('pointerdown', e => {
        if (e.target.closest('button, input') || !e.isPrimary) return;
        if (file) select(file);
        if (e.button !== 0 || target.node.classList.contains('fs-zoom')) return;
        const {node} = target;
        handle.setPointerCapture(e.pointerId);
        gesture = {id: e.pointerId, x: e.clientX, y: e.clientY, left: node.offsetLeft, top: node.offsetTop, moved: false};
        if (file && e.pointerType === 'touch') {
          hold = setTimeout(() => {
            cancel();
            showMenu(file, e.clientX, e.clientY);
          }, 500);
        }
      });
      handle.addEventListener('pointermove', e => {
        if (!gesture || gesture.id !== e.pointerId) return;
        const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y;
        if (!gesture.moved && Math.hypot(dx, dy) < 5) return;
        clearTimeout(hold);
        gesture.moved = true;
        const {node} = target;
        place(node, gesture.left + dx, gesture.top + dy);
        target.pos = {x: node.offsetLeft / host.clientWidth, y: node.offsetTop / host.clientHeight};
      });
      handle.addEventListener('pointerup', e => {
        if (!gesture || gesture.id !== e.pointerId) return;
        const tapped = file && !gesture.moved && e.pointerType === 'touch';
        cancel();
        if (tapped) openPanel(file);
      });
      handle.addEventListener('lostpointercapture', cancel);
      handle.addEventListener('pointercancel', cancel);
    }

    function fileIcon(name, text, tag = -1, pos = null) {
      const node = element('div', 'item', host);
      node.tabIndex = 0;
      node.setAttribute('role', 'button');
      node.setAttribute('aria-description', '双击打开，右键或长按查看更多操作');
      element('div', 'icon', node).innerHTML = paper;
      const label = element('span', 'name', node, name);
      const file = {name, text, tag, pos, node, label};
      items.add(file);
      applyTag(file, tag);
      drag(node, file, file);
      node.addEventListener('dblclick', e => {
        if (!e.target.closest('input')) openPanel(file);
      });
      node.addEventListener('contextmenu', e => {
        e.preventDefault();
        showMenu(file, e.clientX, e.clientY);
      });
      node.addEventListener('keydown', e => {
        if (e.target !== node) return;
        if (e.key === 'Enter' || e.key === ' ') openPanel(file);
        else if (e.key === 'F2') rename(file);
        else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          const rect = node.getBoundingClientRect();
          showMenu(file, rect.left, rect.bottom);
          menu.querySelector('button').focus();
        } else return;
        e.preventDefault();
      });
      layout();
      return file;
    }
    function applyTag(file, tag) {
      file.tag = tag;
      if (tag === -1) file.label.removeAttribute('style');
      else file.label.style.setProperty('--tag', colors[tag]);
      refreshPanel();
      layout();
    }
    function freeName(base, except) {
      const has = name => [...items].some(f => f !== except && f.name === name);
      let name = base, suffix = 2;
      while (has(name)) name = base.replace(/(\.txt)?$/i, ' ' + suffix++ + '$1');
      return name;
    }
    function rename(file) {
      select(file);
      if (editor) return;
      const input = element('input', '', file.node);
      input.value = file.name;
      input.maxLength = 46;
      input.setAttribute('aria-label', '文件名');
      file.label.hidden = true;
      editor = {input, file};
      layout();
      input.focus();
      input.setSelectionRange(0, file.name.replace(/\.txt$/i, '').length);
      input.addEventListener('keydown', e => {
        if (e.isComposing) return;
        if (e.key === 'Escape') input.value = file.name;
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault();
          input.blur();
          file.node.focus();
        }
      });
      input.addEventListener('blur', () => {
        const stem = input.value.trim().replace(/\.txt$/i, '').trim();
        if (stem) file.name = freeName(stem + '.txt', file);
        file.label.textContent = file.name;
        file.label.hidden = false;
        editor = null;
        input.remove();
        refreshPanel();
        layout();
      });
    }
    function duplicate(file) {
      const name = freeName(file.name.replace(/\.txt$/i, '') + ' 副本.txt');
      const copy = fileIcon(name, file.text, file.tag);
      const width = host.clientWidth, height = host.clientHeight;
      const count = Math.max(1, Math.floor((width - 10) / (copy.node.offsetWidth + 14)));
      const rows = Math.max(1, Math.floor(height / (copy.node.offsetHeight + 12)));
      for (let i = 0; i < count * rows; i++) {
        const x = 8 + (i % count) * (copy.node.offsetWidth + 14);
        const y = 8 + Math.floor(i / count) * (copy.node.offsetHeight + 12);
        copy.pos = {x: x / width, y: y / height};
        if (![...items].some(f => f !== copy && Math.abs(f.node.offsetLeft - x) < copy.node.offsetWidth &&
          Math.abs(f.node.offsetTop - y) < copy.node.offsetHeight)) break;
      }
      layout();
      select(copy);
    }
    function remove(file) {
      if (panel?.file === file) closePanel();
      select(null);
      items.delete(file);
      file.node.remove();
      lastRemoved = file;
      undo.hidden = false;
      clearTimeout(undoTimer);
      if (items.size) undoTimer = setTimeout(() => { undo.hidden = true; lastRemoved = null; }, 6000);
    }
    undo.onclick = () => {
      if (!lastRemoved) return;
      const {name, text, tag, pos} = lastRemoved;
      select(fileIcon(freeName(name), text, tag, pos));
      lastRemoved = null;
      undo.hidden = true;
      clearTimeout(undoTimer);
    };

    function showMenu(file, x, y) {
      editor?.input.blur();
      select(file);
      menu.replaceChildren();
      function command(label, action, symbol) {
        const button = element('button', 'command', menu, label);
        if (symbol) element('span', '', button, symbol);
        button.onclick = () => {
          menu.hidden = true;
          action();
        };
      }
      command('打开', () => openPanel(file), '↵');
      command('显示简介', () => openPanel(file, true));
      element('hr', '', menu);
      command('重新命名', () => rename(file), 'F2');
      command('创建副本', () => duplicate(file));
      element('hr', '', menu);
      const tags = element('div', 'tags', menu);
      labels.forEach((tag, i) => {
        const button = element('button', '', tags);
        button.setAttribute('aria-label', tag + '标签');
        button.setAttribute('aria-pressed', file.tag === i);
        button.style.setProperty('--tag', colors[i]);
        button.onclick = () => {
          menu.hidden = true;
          applyTag(file, file.tag === i ? -1 : i);
        };
      });
      element('hr', '', menu);
      command('移除', () => remove(file));
      menu.hidden = false;
      const rect = host.getBoundingClientRect();
      const left = x - rect.left, top = y - rect.top;
      place(menu, left + menu.offsetWidth + 4 > rect.width && left > menu.offsetWidth ? left - menu.offsetWidth : left, top);
    }
    function refreshPanel() {
      if (!panel) return;
      const {title, file, details} = panel;
      title.textContent = file.name + (details ? ' 简介' : '');
      if (!details) return;
      details.replaceChildren();
      const bytes = new TextEncoder().encode(file.text).length;
      for (const [key, val] of [['种类', '纯文本文稿'], ['大小', bytes + ' 字节'], ['位置', '动物光标游乐场'], ['标签', labels[file.tag] || '无']]) {
        element('dt', '', details, key);
        element('dd', '', details, val);
      }
    }
    function closePanel() {
      panel?.node.remove();
      panel = null;
    }
    function openPanel(file, info = false) {
      closePanel();
      select(file);
      const node = element('div', 'window', host);
      node.setAttribute('role', 'dialog');
      node.setAttribute('aria-labelledby', 'fs-caption');
      const bar = element('div', 'bar', node);
      const lights = element('div', 'lights', bar);
      const title = element('div', 'title', bar);
      title.id = 'fs-caption';
      panel = {file, node, title};
      function light(label, glyph, onClick) {
        const button = element('button', '', lights, glyph);
        button.setAttribute('aria-label', label);
        button.onclick = onClick;
        return button;
      }
      function zoom() {
        node.classList.remove('fs-collapse');
        node.classList.toggle('fs-zoom');
        layout();
      }
      const close = light('关闭', '×', closePanel);
      light('折叠或展开', '−', () => {
        panel.pos = {x: node.offsetLeft / host.clientWidth, y: node.offsetTop / host.clientHeight};
        node.classList.remove('fs-zoom');
        node.classList.toggle('fs-collapse');
        layout();
      });
      light('缩放', '＋', zoom);
      bar.addEventListener('dblclick', e => { if (!e.target.closest('button')) zoom(); });
      drag(bar, panel);
      if (info) {
        node.classList.add('fs-info');
        panel.details = element('dl', '', node);
      } else {
        const text = element('textarea', '', node);
        text.value = file.text;
        text.spellcheck = false;
        text.setAttribute('aria-label', '文稿内容，仅保留在本页');
        text.oninput = () => { file.text = text.value; };
      }
      refreshPanel();
      layout();
      if (document.activeElement === file.node && file.node.matches(':focus-visible')) close.focus();
    }
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || editor || !host.clientWidth) return;
      if (!menu.hidden) {
        menu.hidden = true;
        active?.node.focus();
      } else if (panel) closePanel();
      else select(null);
    });
    const example = fileIcon(exampleName(dog), note(dog));
    return next => {
      // Only the untouched example follows the selected animal.
      if (next === dog || !items.has(example) || example.name !== exampleName(dog) || example.text !== note(dog)) return;
      dog = next;
      example.name = example.label.textContent = freeName(exampleName(dog), example);
      example.text = note(dog);
      if (panel?.file === example) {
        const text = panel.node.querySelector('textarea');
        if (text) text.value = example.text;
        refreshPanel();
      }
      layout();
    };
  };
})();
