// SnapShop: photo -> detected items -> cheapest UK retailer links.
// Detection: Gemini (free-tier API key, specific products) or on-device COCO-SSD (no key, generic objects).
(() => {
  const $ = (id) => document.getElementById(id);
  const DEFAULT_MODEL = 'gemini-flash-latest';
  const MAX_SIDE = 1280;
  const TFJS = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js';
  const COCO = 'https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js';

  // ---------- settings ----------
  const store = {
    get(k, d = '') { try { return localStorage.getItem('snapshop.' + k) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('snapshop.' + k, v); } catch {} },
  };
  const settings = () => ({ key: store.get('key').trim(), model: store.get('model', DEFAULT_MODEL).trim() || DEFAULT_MODEL });

  function showMode() {
    $('modeNote').textContent = settings().key
      ? 'Using Gemini to identify specific products.'
      : 'On-device mode: recognises general items only. Add a free Gemini key in Settings for brand and model names.';
  }

  // ---------- retailer links (UK) ----------
  const enc = encodeURIComponent;
  const retailers = [
    { name: 'Cheapest on Google Shopping', best: true, url: (q) => `https://www.google.co.uk/search?tbm=shop&hl=en-GB&gl=uk&tbs=p_ord:p&q=${enc(q)}` },
    { name: 'PriceRunner', url: (q) => `https://www.pricerunner.com/results?q=${enc(q)}` },
    { name: 'eBay (lowest + P&P)', url: (q) => `https://www.ebay.co.uk/sch/i.html?_nkw=${enc(q)}&_sop=15&LH_ItemCondition=1000` },
    { name: 'Amazon (low to high)', url: (q) => `https://www.amazon.co.uk/s?k=${enc(q)}&s=price-asc-rank` },
  ];

  // ---------- image handling ----------
  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => reject(new Error('Could not read that image.'));
      img.src = url;
    });
  }

  function downscale(img) {
    const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s);
    c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  // ---------- Gemini detection ----------
  const PROMPT = `You are a shopping assistant for a UK shopper. Identify every distinct item in this photo that someone could buy online.
Rules:
- Be as specific as the photo allows: include brand, model, colour, size or material when visible or strongly implied.
- Merge identical items into one entry with a quantity.
- Ignore people, pets, plants growing outdoors, walls, floors, windows and other parts of buildings.
- "query" is a short search phrase that would find this exact product on a UK price comparison site.
- "box_2d" is [ymin, xmin, ymax, xmax] of one example of the item, scaled 0-1000.
Return JSON only: {"items":[{"name":string,"query":string,"quantity":number,"confidence":"high"|"medium"|"low","box_2d":[number,number,number,number]}]}`;

  async function detectGemini(canvas, { key, model }) {
    const data = canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${enc(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: 'image/jpeg', data } }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = body?.error?.message || `HTTP ${res.status}`;
      if (res.status === 429) throw new Error('Gemini free-tier limit reached. Wait a minute and try again. ' + msg);
      throw new Error('Gemini error: ' + msg);
    }
    const text = body?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    const json = JSON.parse(text.replace(/^```(json)?|```$/g, '').trim());
    return (json.items || []).filter((i) => i && i.name).map((i) => ({
      name: String(i.name),
      query: String(i.query || i.name),
      quantity: Math.max(1, Number(i.quantity) || 1),
      confidence: ['high', 'medium', 'low'].includes(i.confidence) ? i.confidence : 'medium',
      box: Array.isArray(i.box_2d) && i.box_2d.length === 4
        ? { y0: i.box_2d[0] / 1000, x0: i.box_2d[1] / 1000, y1: i.box_2d[2] / 1000, x1: i.box_2d[3] / 1000 }
        : null,
    }));
  }

  // ---------- on-device detection (COCO-SSD) ----------
  let cocoModel;
  const loadScript = (src) => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Could not load ' + src));
    document.head.appendChild(s);
  });
  const SKIP = new Set(['person', 'bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe', 'traffic light', 'fire hydrant', 'stop sign']);

  async function detectLocal(canvas, onStatus) {
    if (!cocoModel) {
      onStatus('Loading on-device model (first time only, about 5 MB)…');
      if (!window.tf) await loadScript(TFJS);
      if (!window.cocoSsd) await loadScript(COCO);
      cocoModel = await window.cocoSsd.load({ base: 'lite_mobilenet_v2' });
    }
    onStatus('Looking for items…');
    const preds = await cocoModel.detect(canvas, 40, 0.4);
    const W = canvas.width, H = canvas.height, groups = new Map();
    for (const p of preds) {
      if (SKIP.has(p.class)) continue;
      const [x, y, w, h] = p.bbox;
      const g = groups.get(p.class) || { name: p.class, query: p.class, quantity: 0, score: 0, box: null };
      g.quantity++;
      if (p.score > g.score) { g.score = p.score; g.box = { x0: x / W, y0: y / H, x1: (x + w) / W, y1: (y + h) / H }; }
      groups.set(p.class, g);
    }
    return [...groups.values()].map((g) => ({
      ...g,
      name: g.name[0].toUpperCase() + g.name.slice(1),
      confidence: g.score > 0.75 ? 'high' : g.score > 0.55 ? 'medium' : 'low',
    }));
  }

  // ---------- rendering ----------
  function drawBoxes(items) {
    const img = $('preview'), cv = $('boxes');
    const r = img.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    cv.width = r.width * dpr; cv.height = r.height * dpr;
    const ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    // account for object-fit: contain letterboxing
    const s = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight);
    const w = img.naturalWidth * s, h = img.naturalHeight * s, ox = (r.width - w) / 2, oy = (r.height - h) / 2;
    ctx.lineWidth = 3; ctx.font = '800 14px Manrope, sans-serif';
    items.forEach((it, i) => {
      if (!it.box) return;
      const x = ox + it.box.x0 * w, y = oy + it.box.y0 * h, bw = (it.box.x1 - it.box.x0) * w, bh = (it.box.y1 - it.box.y0) * h;
      ctx.strokeStyle = '#ffd84a'; ctx.strokeRect(x, y, bw, bh);
      ctx.fillStyle = '#ffd84a'; ctx.beginPath(); ctx.arc(x + 14, y + 14, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#14172e'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), x + 14, y + 15);
    });
  }

  function linksHtml(q) {
    return retailers.map((r) => {
      const a = document.createElement('a');
      a.href = r.url(q); a.target = '_blank'; a.rel = 'noopener'; a.textContent = r.name;
      if (r.best) a.className = 'best';
      return a.outerHTML;
    }).join('');
  }

  let current = [];
  function renderItems(items) {
    current = items;
    $('tools').hidden = false;
    $('count').textContent = items.length ? `${items.length} item${items.length > 1 ? 's' : ''} found` : 'No items found';
    const list = $('items');
    list.innerHTML = '';
    items.forEach((it, i) => {
      const li = document.createElement('li');
      li.className = 'item';
      li.innerHTML = `<div class="top"><span class="num">${i + 1}</span><div><h3></h3><div class="meta"></div></div></div>
        <label class="meta">Search for<input type="search" enterkeyhint="search"></label>
        <div class="links"></div>`;
      li.querySelector('h3').textContent = it.name;
      li.querySelector('.meta').textContent = `Qty ${it.quantity} · ${it.confidence} confidence`;
      const input = li.querySelector('input'), links = li.querySelector('.links');
      input.value = it.query;
      links.innerHTML = linksHtml(it.query);
      input.addEventListener('input', () => { it.query = input.value.trim() || it.name; links.innerHTML = linksHtml(it.query); });
      list.appendChild(li);
    });
    requestAnimationFrame(() => drawBoxes(items));
  }

  function setStatus(msg, err = false) {
    $('status').textContent = msg;
    $('status').className = 'status' + (err ? ' err' : '');
  }

  // ---------- main flow ----------
  async function handleFile(file) {
    if (!file) return;
    $('start').hidden = true; $('result').hidden = false; $('tools').hidden = true; $('items').innerHTML = '';
    $('boxes').getContext('2d').clearRect(0, 0, $('boxes').width, $('boxes').height);
    try {
      const { img, url } = await loadImage(file);
      $('preview').src = url;
      await $('preview').decode().catch(() => {});
      const canvas = downscale(img);
      const s = settings();
      let items;
      if (s.key) {
        setStatus('Identifying products with Gemini…');
        items = await detectGemini(canvas, s);
      } else {
        items = await detectLocal(canvas, setStatus);
      }
      setStatus(items.length ? 'Tap a link to see prices. Edit a search to make it more specific.' : 'Nothing recognisable found. Try a closer, well-lit photo.');
      renderItems(items);
    } catch (e) {
      console.error(e);
      setStatus(e.message || String(e), true);
      $('tools').hidden = false; $('count').textContent = '';
    } finally {
      $('photo').value = '';
    }
  }

  $('photo').addEventListener('change', (e) => handleFile(e.target.files[0]));
  window.addEventListener('resize', () => current.length && drawBoxes(current));

  $('copyBtn').addEventListener('click', async () => {
    const text = current.map((it, i) => `${i + 1}. ${it.name} x${it.quantity}\n   ${retailers[0].url(it.query)}`).join('\n');
    try { await navigator.clipboard.writeText(text); $('copyBtn').textContent = 'Copied'; }
    catch { $('copyBtn').textContent = 'Copy failed'; }
    setTimeout(() => ($('copyBtn').textContent = 'Copy list'), 1800);
  });

  $('settingsBtn').addEventListener('click', () => {
    const s = settings();
    $('apiKey').value = s.key; $('model').value = s.model;
    $('settings').showModal();
  });
  $('settings').addEventListener('close', () => {
    if ($('settings').returnValue !== 'save') return;
    store.set('key', $('apiKey').value.trim());
    store.set('model', $('model').value.trim() || DEFAULT_MODEL);
    showMode();
  });

  showMode();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
