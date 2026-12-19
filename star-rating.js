/*!
 * 星評価の埋め込み（star-rating.js）
 *
 * 使い方（HTML に貼るのはこの2行だけ）:
 *   <div class="star-rating" data-page="home"></div>
 *   <script src="star-rating.js" data-api="https://star-rating.＜あなたの名前＞.workers.dev" defer></script>
 *
 * 質問の文は data-question で変えられます（例: data-question="この作品はどうでしたか？"）
 *
 * ・文字の入力欄はありません。名前やメールも集めません。
 * ・ブラウザには「ランダムな端末番号」と「評価済みのしるし」だけを保存します。
 * ・端末の特徴を集めて見分ける方法（フィンガープリント）は使っていません。
 */
(() => {
  'use strict';

  const script = document.currentScript;
  const API = ((script && script.dataset.api) || '').replace(/\/$/, '');
  const DEVICE_KEY = 'starRating.device';
  const ratedKey = (page) => `starRating.rated.${page}`;
  const LABELS = ['', 'とても不満', '不満', 'ふつう', '満足', 'とても満足'];

  /* ---------- 見た目（水色と黒）。.sr- で始まる名前だけを使うので、ページのデザインとぶつかりません ---------- */
  const CSS = `
.sr-box{--sr-cyan:#4FD8FF;--sr-bg:#0B1424;--sr-line:rgba(79,216,255,.28);--sr-text:#EEF5FF;--sr-muted:#A9BAD3;
  box-sizing:border-box;max-width:420px;padding:18px 18px 16px;border-radius:18px;border:1px solid var(--sr-line);
  background:linear-gradient(180deg,#101D33,var(--sr-bg));color:var(--sr-text);
  font-family:"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic UI",Meiryo,system-ui,sans-serif;line-height:1.6}
.sr-box *{box-sizing:border-box}
.sr-q{margin:0 0 10px;font-size:1rem;font-weight:700}
.sr-stars{display:flex;gap:6px;margin:0;padding:0;border:0}
.sr-star{position:relative;width:52px;height:52px;padding:0;border:0;border-radius:14px;background:none;cursor:pointer;color:rgba(169,186,211,.45);
  display:grid;place-items:center;touch-action:manipulation;-webkit-tap-highlight-color:transparent;
  transition:color 120ms ease,transform 140ms cubic-bezier(.23,1,.32,1),background-color 160ms ease}
.sr-star svg{width:38px;height:38px;display:block}
.sr-star.is-on{color:var(--sr-cyan);filter:drop-shadow(0 0 6px rgba(79,216,255,.45))}
.sr-star:active{transform:scale(.92)}
.sr-star:focus-visible{outline:3px solid var(--sr-cyan);outline-offset:2px}
.sr-star:disabled{cursor:default}
@media (hover:hover) and (pointer:fine){.sr-star:not(:disabled):hover{background:rgba(79,216,255,.08)}}
.sr-hint{min-height:1.5em;margin:6px 0 0;font-size:.85rem;color:var(--sr-muted)}
.sr-avg{display:flex;align-items:baseline;gap:6px;margin:12px 0 0;padding-top:12px;border-top:1px solid rgba(79,216,255,.14);font-size:.95rem}
.sr-avg b{font-size:1.25rem;color:var(--sr-cyan);font-variant-numeric:tabular-nums}
.sr-avg span{color:var(--sr-muted)}
.sr-thanks{margin:0;font-size:1.05rem;font-weight:700;color:var(--sr-cyan)}
.sr-err{margin:8px 0 0;font-size:.85rem;color:#FF9DB8}
.sr-err:empty{display:none}
.sr-vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (prefers-reduced-motion:reduce){.sr-star{transition:none}}
`;

  const STAR_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2.6l2.83 5.74 6.33.92-4.58 4.47 1.08 6.3L12 17.05l-5.66 2.98 1.08-6.3L2.84 9.26l6.33-.92z"/></svg>';

  /* ---------- 端末番号（ランダムなUUID）。初めて開いたときに作ってブラウザに保存します ---------- */
  const memory = {};
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return memory[k] || null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { memory[k] = v; } },
    del(k) { try { localStorage.removeItem(k); } catch { delete memory[k]; } },
  };

  function makeUUID() {
    if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  function deviceId() {
    let id = store.get(DEVICE_KEY);
    if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
      id = makeUUID();
      store.set(DEVICE_KEY, id);
    }
    return id;
  }

  /* ---------- 表示 ---------- */
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function avgLine(summary) {
    const p = el('p', 'sr-avg');
    if (!summary || !summary.count) {
      p.append(el('span', null, 'まだ評価はありません'));
      return p;
    }
    p.append(el('span', null, '平均'), el('b', null, `★${summary.average.toFixed(1)}`), el('span', null, `（${summary.count}人）`));
    return p;
  }

  function renderThanks(root, summary, justNow) {
    root.replaceChildren();
    const box = el('div', 'sr-box');
    box.append(el('p', 'sr-thanks', justNow ? '評価ありがとうございました！' : '評価ありがとうございました'), avgLine(summary));
    root.append(box);
  }

  function renderForm(root, page, summary) {
    root.replaceChildren();
    const box = el('div', 'sr-box');
    const qId = `sr-q-${page}`;
    const q = el('p', 'sr-q', root.dataset.question || 'このページはいかがでしたか？');
    q.id = qId;
    const group = el('div', 'sr-stars');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-labelledby', qId);
    const hint = el('p', 'sr-hint', '星をタップして評価してください');
    hint.setAttribute('aria-live', 'polite');
    const err = el('p', 'sr-err');
    err.setAttribute('role', 'alert');
    const avg = avgLine(summary);

    const stars = [];
    const paint = (n) => stars.forEach((s, i) => s.classList.toggle('is-on', i < n));
    for (let n = 1; n <= 5; n++) {
      const b = el('button', 'sr-star');
      b.type = 'button';
      b.innerHTML = STAR_SVG;
      b.append(el('span', 'sr-vh', `星${n}つ（${LABELS[n]}）で評価する`));
      b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !b.disabled) { paint(n); hint.textContent = `★${n}　${LABELS[n]}`; } });
      b.addEventListener('focus', () => { if (!b.disabled) { paint(n); hint.textContent = `★${n}　${LABELS[n]}`; } });
      b.addEventListener('click', () => send(n));
      stars.push(b);
      group.append(b);
    }
    group.addEventListener('pointerleave', () => { if (!sending) { paint(0); hint.textContent = '星をタップして評価してください'; } });

    let sending = false;
    async function send(n) {
      if (sending) return;
      sending = true;
      paint(n);
      stars.forEach((s) => { s.disabled = true; });
      hint.textContent = '送信しています…';
      err.textContent = '';
      try {
        const res = await fetch(`${API}/api/rating`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ page, stars: n, device: deviceId() }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 201 || res.status === 409) {
          store.set(ratedKey(page), '1');
          renderThanks(root, data, res.status === 201);
          return;
        }
        err.textContent = res.status === 429
          ? '短い時間にたくさん送られています。少し時間をおいてからお試しください。'
          : '送信できませんでした。時間をおいてもう一度お試しください。';
      } catch {
        err.textContent = '通信できませんでした。電波のよいところでもう一度お試しください。';
      }
      sending = false;
      stars.forEach((s) => { s.disabled = false; });
      paint(0);
      hint.textContent = '星をタップして評価してください';
    }

    box.append(q, group, hint, err, avg);
    root.append(box);
  }

  async function mount(root) {
    const page = root.dataset.page;
    if (!page || !API) {
      console.warn('[star-rating] data-page または data-api が設定されていません');
      return;
    }
    let summary = null;
    let rated = store.get(ratedKey(page)) === '1';
    try {
      const res = await fetch(`${API}/api/rating?page=${encodeURIComponent(page)}`, {
        headers: { 'X-Device-Id': deviceId() },
      });
      if (res.ok) {
        const data = await res.json();
        summary = data;
        // サーバーの記録を正とする（評価が消されたときは、ブラウザのしるしも消して星の欄を出す）
        rated = !!data.rated;
        if (rated) store.set(ratedKey(page), '1');
        else store.del(ratedKey(page));
      }
    } catch {
      /* 平均が読めなくても、星の欄は出す */
    }
    if (rated) renderThanks(root, summary, false);
    else renderForm(root, page, summary);
  }

  function init() {
    if (!document.getElementById('sr-style')) {
      const style = document.createElement('style');
      style.id = 'sr-style';
      style.textContent = CSS;
      document.head.append(style);
    }
    document.querySelectorAll('.star-rating[data-page]').forEach(mount);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
