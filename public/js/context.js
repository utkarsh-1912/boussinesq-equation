// The bar of the open project, on every page. It runs before the page is painted, so nothing jumps.
(() => {
  const bar = document.getElementById('context'), VIEWS = [['overview', 'Overview'], ['ground', 'Ground'], ['calculations', 'Calculations'], ['drawings', 'Drawings'], ['report', 'Report']];
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const make = (tag, attrs, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...kids); return n; };
  const path = location.pathname;
  function show() {
    const list = (Array.isArray(read('projects')) ? read('projects') : []).filter((p) => p && p.id && p.name), open = list.find((p) => p.id === read('active'));
    document.documentElement.toggleAttribute('data-project', Boolean(open));
    bar.hidden = !open;
    if (!open) { bar.replaceChildren(); return; }
    const here = path === '/project' ? location.hash.slice(1) || 'overview' : path.startsWith('/calculators/') ? 'calculations' : path === '/section' ? 'drawings' : '';
    const menu = make('div', { class: 'menu switch', id: 'switch', popover: '' }, ...list.slice(0, 12).map((p) => {
      const b = make('button', { type: 'button', 'data-own': '', ...(p === open && { 'aria-current': 'true' }) }, p.name);
      b.addEventListener('click', () => { try { localStorage.setItem('active', p.id); } catch { return; } if (path === '/project') { menu.hidePopover(); dispatchEvent(new Event('project')); } else location.assign('/project'); });
      return b;
    }), make('a', { href: '/projects' }, 'All projects'));
    const close = make('button', { type: 'button' }, 'Close project');
    close.addEventListener('click', () => { try { localStorage.removeItem('active'); } catch { return; } if (path === '/project') location.assign('/projects'); else { show(); dispatchEvent(new Event('project')); } });
    menu.append(close);
    const button = make('button', { type: 'button', class: 'switcher', popovertarget: 'switch', 'aria-label': `Open project: ${open.name}. Switch project` });
    button.append(make('span', { 'data-own': '' }, open.name));
    menu.addEventListener('beforetoggle', () => { const r = button.getBoundingClientRect(); menu.style.left = `${Math.max(8, r.left + scrollX)}px`; menu.style.top = `${r.bottom + scrollY + 4}px`; });
    const nudge = (way, d) => { const b = make('button', { type: 'button', class: `nudge ${way}`, tabindex: '-1', 'aria-hidden': 'true' }); b.innerHTML = `<svg viewBox="0 0 20 20"><path d="${d}"/></svg>`; return b; };
    const links = make('div', { class: 'context-links' }, ...VIEWS.map(([id, name]) => make('a', { href: `/project#${id}`, ...(id === here && { 'aria-current': path === '/project' ? 'page' : 'true' }) }, name)));
    bar.replaceChildren(button, make('div', { class: 'strip' }, nudge('back', 'm12 5-5 5 5 5'), links, nudge('on', 'm8 5 5 5-5 5')), menu);
  }
  show();
  addEventListener('hashchange', show);
  addEventListener('project', show);
  addEventListener('storage', (e) => { if (e.key === 'projects' || e.key === 'active') show(); });
})();
