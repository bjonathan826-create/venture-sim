const $ = s => document.querySelector(s);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ec = x => (x < 0 ? '−' : '') + 'EC$' + Math.abs(Math.round(x)).toLocaleString('en-US');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* demo year: Year 3 of a guesthouse in Grand Anse, Grenada */
const REV = [41, 44, 52, 38, 30, 26, 29, 12, 18, 31, 39, 58].map(x => x * 1000);
const COST = 28500;
const EV = [
  { m: 1, k: 'city', tag: 'Local news · Grand Anse', n: 'Cruise season peaks', d: 'Two extra ships a week call at St George’s.', a: 6200 },
  { m: 3, k: 'good', tag: 'Marketing', n: 'A travel creator posts your sunset deck', d: 'Bookings jump for the spring.', pr: 6 },
  { m: 5, k: 'bad', tag: 'Operations', n: 'Water heater fails', d: 'Two rooms closed for nine days.', a: -3400 },
  { m: 7, k: 'bad', tag: 'Weather', n: 'Tropical storm passes north', d: 'Guests cancel; the deck needs repairs.', a: -9500, mood: 'storm' },
  { m: 8, k: 'good', tag: 'Insurance', n: 'Claim paid out', d: 'Your policy covers most of the deck repairs.', a: 7000 },
  { m: 9, k: 'city', tag: 'Local news · Grand Anse', n: 'Reef festival returns', d: 'Divers fill every guesthouse on the bay.', a: 4300 },
  { m: 11, k: 'good', tag: 'Season', n: 'Christmas sells out', d: 'Every room booked from the 20th.', a: 8800, mood: 'night' }
];
const MOODS_BY_MONTH = ['day', 'day', 'golden', 'day', 'golden', 'day', 'golden', 'storm', 'day', 'golden', 'dusk', 'night'];
const MLEN = 1700;

export function startUI(api) {
  const app = $('#ui');
  app.innerHTML = `
  <header class="bar glass">
    <div class="brand"><span class="logo" aria-hidden="true"></span><div><b>Harbour View Co.</b><small>Guesthouse · Grand Anse, Grenada</small></div></div>
    <div class="stats">
      <div class="stat"><small>Year</small><b>3<i>/10</i></b></div>
      <div class="stat"><small>Cash</small><b id="cash">EC$62,400</b></div>
      <div class="stat"><small>Revenue</small><b id="rev">EC$0</b></div>
      <div class="stat"><small>PR</small><b id="pr">58</b></div>
    </div>
  </header>
  <div class="stamp" id="stamp" aria-live="polite"></div>
  <aside class="events" id="events" aria-live="polite"></aside>
  <section class="dock glass" id="dock">
    <div class="moods" role="group" aria-label="Lighting">${['day', 'golden', 'dusk', 'night', 'storm'].map(m => `<button data-mood="${m}" aria-pressed="false">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}</div>
    <div class="row">
      <label class="q">Quality <select id="qsel"><option value="0">Low</option><option value="1">Balanced</option><option value="2">High</option></select></label>
      <button class="go" id="play">▶ Play Year 3</button>
    </div>
    <p class="hint">Drag to look around · pinch or scroll to zoom</p>
  </section>
  <div class="timeline glass" id="tl" hidden><div class="months">${MON.map((m, i) => `<div class="mo" data-i="${i}"><span class="fill"></span><em>${m}</em>${EV.filter(e => e.m === i).map(e => `<i class="pip ${e.k}"></i>`).join('')}</div>`).join('')}</div><button class="skip" id="skip">Skip</button></div>
  <div class="sum" id="sum" hidden></div>`;
  const qsel = $('#qsel'); qsel.value = api.getQ();
  const markMood = () => document.querySelectorAll('[data-mood]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mood === api.mood()));
  markMood();
  app.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.mood) { api.setMood(b.dataset.mood); markMood(); }
    if (b.id === 'play') play();
    if (b.id === 'skip') finish(true);
    if (b.id === 'again') { $('#sum').hidden = true; play(); }
    if (b.id === 'free') { $('#sum').classList.remove('on'); setTimeout(() => $('#sum').hidden = true, 400); $('#dock').hidden = false; api.camFree(); }
  });
  qsel.addEventListener('change', () => api.setQuality(+qsel.value));

  /* animated numbers */
  const tween = (el, from, to, ms, fmt) => { const t0 = performance.now(); const f = () => { const k = Math.min(1, (performance.now() - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (to - from) * e); if (k < 1) requestAnimationFrame(f); }; f(); };
  let timer = [], run = null;
  function card(e) {
    const el = document.createElement('article'); el.className = 'ev ' + e.k;
    el.innerHTML = `<span class="tag">${esc(e.tag)}</span><h4>${esc(e.n)}</h4><p>${esc(e.d)}</p>${e.a ? `<b class="amt ${e.a < 0 ? 'neg' : 'pos'}">${e.a > 0 ? '+' : ''}${ec(e.a)}</b>` : `<b class="amt pos">+${e.pr} PR</b>`}`;
    const box = $('#events'); box.prepend(el); requestAnimationFrame(() => el.classList.add('in'));
    [...box.children].forEach((c, i) => { c.style.setProperty('--i', i); if (i > 2) { c.classList.add('out'); setTimeout(() => c.remove(), 500); } });
  }
  function play() {
    clearAll(); $('#dock').hidden = true; $('#tl').hidden = false; $('#events').innerHTML = '';
    document.querySelectorAll('.mo').forEach(m => m.classList.remove('done', 'now'));
    const t0 = performance.now(); api.camFly(t0, MLEN * 12);
    run = { cash: 62400, rev: 0, pr: 58, t0 };
    for (let i = 0; i < 12; i++) timer.push(setTimeout(() => month(i), i * MLEN));
    timer.push(setTimeout(() => finish(false), 12 * MLEN + 400));
  }
  function month(i) {
    const R = run; if (!R) return;
    const evs = EV.filter(e => e.m === i), delta = REV[i] - COST + evs.reduce((s, e) => s + (e.a || 0), 0);
    tween($('#cash'), R.cash, R.cash + delta, MLEN * .8, ec); tween($('#rev'), R.rev, R.rev + REV[i], MLEN * .8, ec);
    R.cash += delta; R.rev += REV[i]; evs.forEach(e => { if (e.pr) { tween($('#pr'), R.pr, R.pr + e.pr, 800, x => Math.round(x)); R.pr += e.pr; } });
    const mood = evs.find(e => e.mood)?.mood || MOODS_BY_MONTH[i]; api.setMood(mood); markMood();
    if (mood === 'storm') setTimeout(api.lightning, 500);
    const st = $('#stamp'); st.innerHTML = `<b>${MON[i]}</b><span>2029</span>`; st.classList.remove('on'); void st.offsetWidth; st.classList.add('on');
    document.querySelectorAll('.mo').forEach((m, j) => { m.classList.toggle('done', j < i); m.classList.toggle('now', j === i); m.style.setProperty('--d', MLEN + 'ms'); });
    evs.forEach((e, k) => timer.push(setTimeout(() => card(e), 250 + k * 400)));
  }
  function clearAll() { timer.forEach(clearTimeout); timer = []; }
  function finish(skipped) {
    clearAll(); if (!run) return;
    if (skipped) { run.cash = 62400 + REV.reduce((a, b) => a + b, 0) - COST * 12 + EV.reduce((s, e) => s + (e.a || 0), 0); run.rev = REV.reduce((a, b) => a + b, 0); run.pr = 64; $('#cash').textContent = ec(run.cash); $('#rev').textContent = ec(run.rev); $('#pr').textContent = run.pr; api.setMood('night'); markMood(); }
    $('#tl').hidden = true; $('#stamp').classList.remove('on');
    document.querySelectorAll('.ev').forEach(c => { c.classList.add('out'); setTimeout(() => c.remove(), 500); });
    const net = run.rev - COST * 12 + EV.reduce((s, e) => s + (e.a || 0), 0), mx = Math.max(...REV);
    const S = $('#sum'); S.hidden = false;
    S.innerHTML = `<div class="sc glass">
      <div class="sc-h"><span class="kick">Year 3 · 2029 report</span><span class="grade">B+</span></div>
      <h2>A storm dented August, but Christmas made up for it</h2>
      <div class="kpis">
        <div><small>Revenue</small><b data-v="${run.rev}">EC$0</b></div>
        <div><small>Net profit</small><b data-v="${net}" class="${net < 0 ? 'neg' : 'pos'}">EC$0</b></div>
        <div><small>Cash at year-end</small><b data-v="${run.cash}">EC$0</b></div>
      </div>
      <div class="chart" role="img" aria-label="Monthly revenue">${REV.map((r, i) => `<div class="bcol"><span class="bv ${EV.some(e => e.m === i && e.k === 'bad') ? 'bad' : ''}" style="--h:${r / mx * 100}%;--dl:${i * 45}ms"></span><em>${MON[i][0]}</em></div>`).join('')}</div>
      <ul class="notes"><li><i class="dot city"></i>2 local news stories brought in ${ec(10500)}</li><li><i class="dot bad"></i>The storm cost ${ec(9500)}; insurance returned ${ec(7000)}</li><li><i class="dot good"></i>Reputation up 6 points to 64</li></ul>
      <div class="acts"><button class="go" id="free">Explore the scene</button><button class="ghost" id="again">Replay</button></div>
    </div>`;
    requestAnimationFrame(() => { S.classList.add('on'); S.querySelectorAll('[data-v]').forEach(b => tween(b, 0, +b.dataset.v, 1200, ec)); });
    api.camFree(); run = null;
  }
}
