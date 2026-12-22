/* ==========================================================================
   Homepage scripts. Plain JS, loaded after the template bundle (main.min.js).
   ========================================================================== */

/* Big screens zoom the whole page (CSS zoom on the root, set in
   _includes/head/custom.html). Chrome then reports getBoundingClientRect() in
   zoomed pixels and Safari in CSS pixels, while innerHeight and scroll offsets
   stay window pixels. rectPerCss / rectPerWindow convert between them. */
function pageScale() {
  var zoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  var body = document.body;
  var rectPerCss = body.getBoundingClientRect().width / body.offsetWidth || 1;
  return { zoom: zoom, rectPerCss: rectPerCss, rectPerWindow: rectPerCss / zoom };
}

/* The template's greedy navigation (main.min.js) moved the links that did not
   fit into a menu button. The nav pill now keeps every section and scrolls
   sideways instead (see the Nav module below), and the button is gone from
   _includes/masthead.html; its resize handler calls updateNav by name, so make
   that a no-op. */
window.updateNav = function () {};

/* Author lists: each name in a span.au, which the CSS keeps on one line; only
   the justified text below may end a line inside a name, at a cost. The names
   are separated by ", " and none holds a comma, so splitting the markup there
   never cuts into a tag.
   Titles, summaries, news, the Biography and Service: each hyphenated word
   ("Vision-Language-Action", "robot-use") in a span.nobr, so a line does not end
   on a hyphen (in a title it may, below, where that fills the line). */
(function () {
  Array.prototype.forEach.call(document.querySelectorAll('.authors'), function (el) {
    el.innerHTML = el.innerHTML.trim().split(/,\s+/).map(function (name) {
      return '<span class="au">' + name + '</span>';
    }).join(', ');
  });

  var HYPHENATED = /[^\s\-]*-[^\s]*/g;
  Array.prototype.forEach.call(document.querySelectorAll('.pub-list li > strong, .pub-title, .pub-summary, .news-card li, .bio-card > p, .info-card li'), function (el) {
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [], n;
    while ((n = walker.nextNode())) if (n.nodeValue.indexOf('-') >= 0) nodes.push(n);
    nodes.forEach(function (node) {
      var text = node.nodeValue, frag = document.createDocumentFragment(), last = 0, m;
      HYPHENATED.lastIndex = 0;
      while ((m = HYPHENATED.exec(text))) {
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        var span = document.createElement('span');
        span.className = 'nobr';
        span.textContent = m[0];
        frag.appendChild(span);
        last = m.index + m[0].length;
      }
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      node.parentNode.replaceChild(frag, node);
    });
  });
})();

/* Videos with class "lazy-video" use preload="none", so nothing is downloaded
   until they scroll into view and start playing (muted). Each video is started
   once; a visitor who pauses it stays in control. */
(function () {
  var videos = document.querySelectorAll('video.lazy-video');
  if (!videos.length) return;

  function start(v) {
    if (v.played.length) return;
    v.muted = true;
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
  }

  if (!('IntersectionObserver' in window)) {
    Array.prototype.forEach.call(videos, start);
    return;
  }

  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        observer.unobserve(entry.target);
        start(entry.target);
      }
    });
  }, { threshold: 0.25 });

  Array.prototype.forEach.call(videos, function (v) { observer.observe(v); });
})();

/* News: consecutive items from the same month share one date label, and only
   the newest `data-show` items are listed until "Show all news" is clicked
   (`data-show-narrow` on screens narrower than 925px, where the list does not
   scroll inside the card and would run long). */
(function () {
  var card = document.querySelector('.news-card');
  var list = card && card.querySelector('ul');
  if (!list) return;

  var items = list.children, prev = null, i;
  for (i = 0; i < items.length; i++) {
    var date = items[i].querySelector('code');
    var text = date ? date.textContent.trim() : null;
    if (text && text === prev) items[i].classList.add('news-same-date');
    prev = text;
  }

  var narrow = window.matchMedia('(max-width: 924px)');
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'news-more';
  btn.addEventListener('click', function () {
    var open = card.classList.toggle('news-open');
    btn.textContent = open ? 'Show less ↑' : 'Show all news ↓';
    list.dispatchEvent(new Event('scroll'));
  });

  function limit() {
    var show = parseInt(card.getAttribute(narrow.matches && card.hasAttribute('data-show-narrow') ? 'data-show-narrow' : 'data-show'), 10);
    if (!(show > 0)) show = items.length;
    for (var i = 0; i < items.length; i++) items[i].classList.toggle('news-extra', i >= show);
    if (items.length > show) {
      if (!btn.parentNode) list.parentNode.insertBefore(btn, list.nextSibling);
      btn.textContent = card.classList.contains('news-open') ? 'Show less ↑' : 'Show all news ↓';
    } else if (btn.parentNode) {
      btn.parentNode.removeChild(btn);
    }
    list.dispatchEvent(new Event('scroll'));
  }

  if (narrow.addEventListener) narrow.addEventListener('change', limit);
  else if (narrow.addListener) narrow.addListener(limit);
  limit();
})();

/* News list: on wide screens it scrolls inside the card (see _redesign.scss);
   fade its bottom edge while there is more below. */
(function () {
  var list = document.querySelector('.news-card ul');
  if (!list) return;

  function fade() {
    list.classList.toggle('news-fade', list.scrollHeight - list.scrollTop - list.clientHeight > 2);
  }

  list.addEventListener('scroll', fade, { passive: true });
  window.addEventListener('resize', fade);
  fade();
})();

/* Nav: the section in view is marked .is-current (blue) in the top nav pill
   (narrow screens) and in the sidebar outline (wide screens). In the outline the
   sections above it are .is-passed, and each item's --fill (0 to 1) fills the
   rail from its dot toward the next as far as the reader has come: empty at
   the top of the page, at a dot when that section's title reaches LINE (140px
   from the top of the window), full at the bottom. Sections whose titles the
   page cannot scroll up that far share the last stretch of scrolling. */
(function () {
  var sections = [], byId = {};
  Array.prototype.forEach.call(document.querySelectorAll('#site-nav a[href*="#"], .side-nav a[href*="#"]'), function (a) {
    var id = a.getAttribute('href').split('#')[1];
    var target = document.getElementById(id);
    if (!target) return;
    // the anchor is an empty span before the section title; measure the title
    var title = (target.closest('p') && target.closest('p').nextElementSibling) || target;
    if (!byId[id]) sections.push(byId[id] = { target: target, title: title, links: [], item: null });
    byId[id].links.push(a);
    if (a.closest('.side-nav')) byId[id].item = a.parentNode;
  });
  if (!sections.length) return;
  sections.sort(function (x, y) { return x.target.getBoundingClientRect().top - y.target.getBoundingClientRect().top; });

  var LINE = 140, pending = false;
  function update() {
    pending = false;
    // all in the units of getBoundingClientRect (see pageScale)
    var k = pageScale().rectPerWindow, page = document.documentElement.getBoundingClientRect();
    var y = -page.top, line = LINE * k, last = sections.length - 1;
    var end = Math.max(0, page.height - window.innerHeight * k);
    // the scroll position at which each section begins
    var starts = sections.map(function (s, i) { return i ? s.title.getBoundingClientRect().top + y - line : 0; });
    var j = last;
    while (j > 0 && starts[j] > end) j--;
    for (var k = j + 1; k <= last; k++) starts[k] = starts[j] + (end - starts[j]) * (k - j) / (last - j);
    var pos = 0;
    for (var i = 0; i < last; i++) {
      if (y >= starts[i + 1] - 1) { pos = i + 1; continue; }
      pos = i + Math.max(0, (y - starts[i]) / (starts[i + 1] - starts[i]));
      break;
    }
    var current = Math.floor(pos), part = pos - current;
    sections.forEach(function (s, i) {
      s.links.forEach(function (a) {
        a.classList.toggle('is-current', i === current);
        a.classList.toggle('is-passed', i < current);
      });
      if (s.item) s.item.style.setProperty('--fill', i < current ? 1 : i === current ? part.toFixed(3) : 0);
    });
    reveal(current);
  }

  /* The nav pill on narrow screens scrolls sideways when the sections are wider
     than it: bring the current one to the middle when it changes, and fade the
     edges that have more beyond them. */
  var pill = document.querySelector('#site-nav .visible-links'), revealed = -1;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');

  function edges() {
    if (!pill) return;
    var more = pill.scrollWidth - pill.clientWidth;
    pill.classList.toggle('fade-l', more > 1 && pill.scrollLeft > 1);
    pill.classList.toggle('fade-r', more > 1 && pill.scrollLeft < more - 1);
  }

  function reveal(i) {
    if (!pill || i === revealed || pill.scrollWidth <= pill.clientWidth) return;
    var a = sections[i].links.filter(function (l) { return pill.contains(l); })[0];
    if (!a) return;
    revealed = i;
    var box = pill.getBoundingClientRect(), r = a.getBoundingClientRect();
    var left = pill.scrollLeft + (r.left - box.left) - (box.width - r.width) / 2;
    pill.scrollTo({ left: Math.max(0, left), behavior: still.matches || !box.width ? 'auto' : 'smooth' });
  }

  if (pill) {
    pill.addEventListener('scroll', edges, { passive: true });
    window.addEventListener('resize', function () { revealed = -1; edges(); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { revealed = -1; update(); edges(); });
  }

  window.addEventListener('scroll', function () {
    if (!pending) { pending = true; window.requestAnimationFrame(update); }
  }, { passive: true });
  window.addEventListener('resize', update);
  update();
  edges();
})();

/* GitHub star counts: a link with data-gh-stars="owner/repo" gets "★ 1.2k"
   appended. Counts are cached for an hour in localStorage (the unauthenticated
   API allows 60 requests per hour per visitor). If anything fails, the link is
   left as it is rather than showing an empty or wrong number. */
(function () {
  var links = document.querySelectorAll('[data-gh-stars]');
  if (!links.length || !window.fetch) return;

  var TTL = 36e5;

  function fmt(n) {
    if (n < 1000) return String(n);
    return (n / 1000).toFixed(n < 10000 ? 1 : 0).replace(/\.0$/, '') + 'k';
  }

  function cached(repo) {
    try {
      var c = JSON.parse(localStorage.getItem('gh-stars:' + repo));
      if (c && Date.now() - c.t < TTL) return c.n;
    } catch (e) {}
    return null;
  }

  function remember(repo, n) {
    try { localStorage.setItem('gh-stars:' + repo, JSON.stringify({ n: n, t: Date.now() })); } catch (e) {}
  }

  var pending = {};
  function stars(repo) {
    var n = cached(repo);
    if (n !== null) return Promise.resolve(n);
    if (!pending[repo]) {
      pending[repo] = fetch('https://api.github.com/repos/' + repo)
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          var n = d && typeof d.stargazers_count === 'number' ? d.stargazers_count : null;
          if (n !== null) remember(repo, n);
          return n;
        })
        .catch(function () { return null; });
    }
    return pending[repo];
  }

  Array.prototype.forEach.call(links, function (a) {
    stars(a.getAttribute('data-gh-stars')).then(function (n) {
      if (n === null) return;
      var s = document.createElement('span');
      s.className = 'gh-stars';
      s.textContent = '★ ' + fmt(n);
      a.appendChild(s);
      a.title = n + ' stars on GitHub';
    });
  });
})();

/* All Publications: one list, sorted once for everyone (see CLAUDE.md). Each item
   carries its group, data-group="first" | "corresponding" | "collab", and its topics,
   data-topics="agent robotics" (kramdown `- {: data-group="…" data-topics="…"}`).
   The first tab shows the papers the user leads, as first, co-first or
   corresponding author, and the second all; the chips choose a topic. There is no Collaborations tab (the user took it out): those papers
   show under All. The shown papers are then regrouped on a year timeline: a paper's
   year is its data-year, or else the last year in its venue ("ICML 2026").
   Without this script the whole list simply shows. */
(function () {
  var box = document.querySelector('.pub-tabs');
  var list = box && box.querySelector('.pub-list');
  if (!list) return;

  var GROUPS = [
    ['lead', 'First, Co-first & Corresponding'],
    ['all', 'All'],
  ];
  var LEAD = ['first', 'corresponding'];   // the data-group values under the first tab
  var TOPICS = [
    ['agent', '🤖 Agent'],
    ['robotics', '🦾 Robotics'],
    ['multimedia', '🖼️ Multimedia'],
  ];
  var items = Array.prototype.slice.call(list.querySelectorAll('li'));

  // year label for every item; CSS shows it only on the first shown paper of a year
  items.forEach(function (li) {
    var year = li.getAttribute('data-year');
    if (!year) {
      var found = (li.querySelector('.venue') || li).textContent.match(/(?:19|20)\d\d/g) || [];
      year = found.length ? found[found.length - 1] : '';
      li.setAttribute('data-year', year);
    }
    var label = document.createElement('span');
    label.className = 'pub-year';
    label.setAttribute('aria-hidden', 'true');
    label.textContent = year;
    li.insertBefore(label, li.firstChild);
  });

  var empty = document.createElement('p');
  empty.className = 'pub-empty';
  empty.textContent = 'No papers under this topic yet.';
  empty.hidden = true;
  list.appendChild(empty);
  list.id = 'pub-list';
  list.setAttribute('role', 'tabpanel');

  // toolbar: group tabs on the left, topic chips on the right
  var toolbar = document.createElement('div');
  toolbar.className = 'pub-toolbar';
  var tablist = document.createElement('div');
  tablist.className = 'pub-tablist';
  tablist.setAttribute('role', 'tablist');
  var tabs = GROUPS.map(function (g, i) {
    var tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'pub-tab';
    tab.id = 'pub-tab-' + g[0];
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', list.id);
    tab.setAttribute('data-group', g[0]);
    tab.textContent = g[1];
    tablist.appendChild(tab);
    return tab;
  });
  toolbar.appendChild(tablist);

  var used = {};
  items.forEach(function (li) {
    (li.getAttribute('data-topics') || '').split(/\s+/).forEach(function (t) { if (t) used[t] = true; });
  });
  var filter = document.createElement('div');
  filter.className = 'pub-filter';
  filter.setAttribute('role', 'group');
  filter.setAttribute('aria-label', 'Filter by topic');
  var chips = [['all', 'All']].concat(TOPICS.filter(function (t) { return used[t[0]]; })).map(function (t) {
    var chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'pub-chip';
    chip.setAttribute('data-topic', t[0]);
    chip.textContent = t[1];
    filter.appendChild(chip);
    return chip;
  });
  toolbar.appendChild(filter);

  var group = GROUPS[0][0], topic = 'all';

  function apply() {
    tabs.forEach(function (tab) {
      var on = tab.getAttribute('data-group') === group;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      if (on) list.setAttribute('aria-labelledby', tab.id);
    });
    chips.forEach(function (chip) {
      chip.setAttribute('aria-pressed', chip.getAttribute('data-topic') === topic ? 'true' : 'false');
    });

    var shown = items.filter(function (li) {
      var topics = (li.getAttribute('data-topics') || '').split(/\s+/);
      return (group === 'all' || LEAD.indexOf(li.getAttribute('data-group')) >= 0) &&
             (topic === 'all' || topics.indexOf(topic) >= 0);
    });
    items.forEach(function (li) { li.hidden = shown.indexOf(li) < 0; });
    empty.hidden = shown.length > 0;

    // regroup the shown papers by year, and mark the ends of the timeline
    var prevYear = null;
    shown.forEach(function (li, i) {
      var year = li.getAttribute('data-year');
      li.classList.toggle('is-year-first', year !== prevYear);
      li.classList.toggle('is-first', i === 0);
      li.classList.toggle('is-last', i === shown.length - 1);
      prevYear = year;
    });
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener('click', function () {
      group = tab.getAttribute('data-group');
      apply();
    });
    tab.addEventListener('keydown', function (e) {
      var step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      var next = tabs[(i + step + tabs.length) % tabs.length];
      group = next.getAttribute('data-group');
      apply();
      next.focus();
    });
  });
  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      topic = chip.getAttribute('data-topic');
      apply();
    });
  });

  box.insertBefore(toolbar, box.firstChild);
  apply();
})();

/* Sidebar on wide screens: sticky, and it never moves (the user asked): it
   starts where it sticks, its margin-top set so. The photo sits AIR from the
   top of the window and the rest follows at its own spacing, the outline right
   under the links; what height is left stays below it (the user wanted the
   outline close up, not the sidebar spread out or centered). Without EDGE left
   below, the sidebar moves up, to EDGE from the top at most, and then the photo
   gets smaller (130px at the least). Only a window too short even for that lets
   the sidebar scroll until its end shows. The content column follows the photo
   (--content-shift on #main), so the first section title stays level with the
   top of the photo. Everything here is in CSS pixels, which the big-screen
   zoom scales (see pageScale). */
(function () {
  var sidebar = document.querySelector('.sidebar.sticky');
  var avatar = sidebar && sidebar.querySelector('.author__avatar img');
  var nav = sidebar && sidebar.querySelector('.side-nav');
  var main = document.getElementById('main');
  if (!avatar || !nav || !main) return;
  var wide = window.matchMedia('(min-width: 925px)');
  var AIR = 32, EDGE = 16, SMALLEST = 130;   // AIR: where #main's margin puts the first title

  function layout() {
    avatar.style.maxWidth = '';
    sidebar.style.marginTop = '';
    if (!wide.matches) {
      main.style.removeProperty('--content-shift');
      sidebar.style.top = '';
      return;
    }
    var scale = pageScale();
    var h = window.innerHeight / scale.zoom;
    function column() {
      return (nav.getBoundingClientRect().bottom - avatar.getBoundingClientRect().top) / scale.rectPerCss;
    }
    var height = column(), top = Math.min(AIR, Math.floor(h - height - EDGE));
    if (top < EDGE) {
      avatar.style.maxWidth = Math.max(SMALLEST, avatar.offsetWidth - (EDGE - top)) + 'px';
      height = column();
      top = Math.min(AIR, Math.floor(h - height - EDGE));
    }
    // where it starts is where it sticks: no move when the page scrolls
    var natural = (main.getBoundingClientRect().top - document.documentElement.getBoundingClientRect().top) / scale.rectPerCss;
    if (top >= EDGE) {
      sidebar.style.marginTop = top - natural + 'px';
      main.style.setProperty('--content-shift', top - AIR + 'px');
    } else {
      main.style.setProperty('--content-shift', natural - AIR + 'px');
    }
    sidebar.style.top = top + 'px';
  }

  // again when the web fonts and the photo are in, and while (and once after)
  // the window is resized: sizes can lag a frame behind the resize event
  layout();
  var resizing = 0, settle = 0;
  window.addEventListener('resize', function () {
    if (!resizing) resizing = requestAnimationFrame(function () { resizing = 0; layout(); });
    clearTimeout(settle);
    settle = setTimeout(layout, 250);
  });
  window.addEventListener('load', layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
})();

/* Visitor map and Total Views in the footer, from the site's own counter: a
   Cloudflare Worker on the site's domain (worker/; /api/visit, /api/visitors).
   The Worker locates each visit by city, so visits from mainland China count
   too, which the third-party map widget used before missed. Each page load counts
   as a view, and once per browser per day as a visit from its place; only on the
   published domain, so previews do not count. The map shows every place since
   counting began; the more visits, the darker its marker, and a soft halo means
   a visit in the last three days. The
   land is images/visitor-map.svg and the markers use its projection. Map and
   views stay hidden until the numbers arrive. */
(function () {
  var map = document.getElementById('visitor-map');
  var views = document.querySelector('.site-views');
  if (!window.fetch || (!map && !views)) return;

  if (location.hostname === 'chenyanzhe.page') {
    var first = true;
    try {
      first = Date.now() - (+localStorage.getItem('visit:last') || 0) > 864e5;
      if (first) localStorage.setItem('visit:last', Date.now());
    } catch (e) {}
    fetch('/api/visit', {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ first: first }),
    }).catch(function () {});
  }

  fetch('/api/visitors', { headers: { accept: 'application/json' } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (data) {
      if (!data) return;
      if (views && data.pageviews > 0) {
        views.querySelector('.site-views__n').textContent = data.pageviews.toLocaleString('en-US');
        views.hidden = false;
      }
      if (map && data.places && data.places.length) draw(data.places);
    })
    .catch(function () {});

  // jVectorMap's world_mill frame: Miller projection, central meridian 11.5,
  // 900 x 440.7 (the land image is cropped to 409 high)
  function project(lat, lon) {
    var R = 6381372, D = Math.PI / 180;
    if (lon < -168.5) lon += 360;
    var x = R * (lon - 11.5) * D;
    var y = -R * Math.log(Math.tan((45 + 0.4 * lat) * D)) / 0.8;
    return [(x + 20004297.151525836) / 40030869.546275226 * 900,
            (y + 12671671.123330014) / 19602063.148465134 * 440.70631074413296];
  }

  function draw(places) {
    var svg = map.querySelector('svg'), tip = map.querySelector('.visitor-map__tip');
    var names = window.Intl && Intl.DisplayNames ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
    // Hong Kong, Macao and Taiwan as parts of China (the user asked)
    var REGIONS = { HK: 'Hong Kong, China', MO: 'Macao, China', TW: 'Taiwan, China' };
    function country(cc) {
      if (REGIONS[cc]) return REGIONS[cc];
      try { return (names && names.of(cc)) || cc; } catch (e) { return cc; }
    }
    // Every marker the same size; only its colour says how many visits, from the
    // light end of RAMP (one visit) to the dark end (50 or more), on a log scale
    // so that one busy place does not wash out all the others. The site's blue,
    // but vivid (OKLCH chroma .13 to .165), so it stands out from the grey-blue
    // land, and never dark: earlier ramps ending in navy and in #0160c1 looked too
    // heavy, and teal did not match the page.
    var RAMP = ['#72adfb', '#609ef1', '#4d90e7', '#3a81dd', '#2573d2'];
    function shade(n) {
      var t = Math.min(1, Math.log(Math.max(1, n)) / Math.log(50)) * (RAMP.length - 1);
      var i = Math.min(RAMP.length - 2, Math.floor(t)), f = t - i;
      var a = parseInt(RAMP[i].slice(1), 16), b = parseInt(RAMP[i + 1].slice(1), 16);
      return 'rgb(' + [16, 8, 0].map(function (s) {
        return Math.round(((a >> s) & 255) * (1 - f) + ((b >> s) & 255) * f);
      }).join(',') + ')';
    }
    var visits = function (n) { return n + (n > 1 ? ' visits' : ' visit'); };
    // visited in the last three days: a soft halo, on the map and in the list
    var isRecent = function (p) { return p.days < 3; };

    // One place per city: rows of the same city (Cloudflare gives it slightly
    // different coordinates, or a district's name) are added up, at the busiest
    // row's spot. Hong Kong, Macao and Singapore count as one city each, whatever
    // district a visit was put in; ALIAS joins names that mean the same city.
    var WHOLE = { HK: 'Hong Kong', MO: 'Macao', SG: 'Singapore' };
    var ALIAS = { 'US|New York': 'New York City' };
    var byCity = {}, list = [];
    places.forEach(function (p) {
      var city = WHOLE[p.cc] || ALIAS[p.cc + '|' + p.city] || p.city || '';
      var key = p.cc + '|' + city, q = byCity[key];
      if (!q) list.push(q = byCity[key] = { cc: p.cc, city: city, lat: p.lat, lon: p.lon, n: 0, top: 0, days: Infinity });
      if (p.days < q.days) q.days = p.days;
      if (p.n > q.top) { q.lat = p.lat; q.lon = p.lon; q.top = p.n; }
      q.n += p.n;
    });

    // Every marker is a region, and the tooltip always names the region, with the
    // cities listed under it (naming only the markers that happened to overlap
    // left a lone "Kobe, Japan" beside "Japan"). Large countries are split, each
    // place going to the region of its nearest anchor city; any other country is
    // one region. All of a region's places share one marker.
    var AREAS = {   // country: [region, [lat, lon] of its anchor cities...]
      CN: [
        ['Yangtze River Delta', [31.23, 121.47], [32.06, 118.8], [30.27, 120.16], [29.87, 121.55], [31.82, 117.23]],
        ['Greater Bay Area', [23.13, 113.26], [22.54, 114.06], [22.3, 114.17], [22.2, 113.55]],
        ['South China', [22.82, 108.32], [20.04, 110.32], [23.35, 116.68], [25.27, 110.29]],
        ['East China', [36.67, 117], [36.07, 120.38], [26.07, 119.3], [24.48, 118.09], [28.68, 115.86]],
        ['North China', [39.9, 116.4], [39.13, 117.2], [38.04, 114.51], [37.87, 112.55], [40.84, 111.75]],
        ['Northeast China', [41.8, 123.43], [43.82, 125.32], [45.8, 126.53], [38.91, 121.6]],
        ['Central China', [34.75, 113.63], [30.59, 114.31], [28.23, 112.94]],
        ['Sichuan Basin', [30.57, 104.07], [29.56, 106.55], [31.47, 104.68], [30.84, 106.11]],
        ['Southwest China', [25.04, 102.72], [26.65, 106.63], [29.65, 91.1]],
        ['Northwest China', [34.34, 108.94], [36.06, 103.83], [38.49, 106.23], [36.62, 101.78], [43.83, 87.62]],
      ],
      US: [
        ['San Francisco Bay Area', [37.77, -122.42], [37.34, -121.89]],
        ['Southern California', [34.05, -118.24], [32.72, -117.16]],
        ['Pacific Northwest', [47.61, -122.33], [45.52, -122.68], [45.84, -119.7]],
        ['Mountain West', [39.74, -104.99], [40.76, -111.89], [33.45, -112.07], [36.17, -115.14], [35.08, -106.65]],
        ['Midwest', [41.88, -87.63], [41.26, -95.86], [44.98, -93.27], [38.63, -90.2], [42.33, -83.05], [39.96, -83], [39.1, -94.58]],
        ['South Central', [32.78, -96.8], [29.76, -95.37], [36.15, -95.99], [29.95, -90.07]],
        ['Southeast', [35.23, -80.84], [35.45, -78.43], [32.85, -79.97], [33.75, -84.39], [25.76, -80.19], [36.16, -86.78]],
        ['Northeast & Mid-Atlantic', [40.71, -74.01], [42.36, -71.06], [39.95, -75.17], [40.44, -80], [38.9, -77.04]],
      ],
      CA: [
        ['Western Canada', [49.28, -123.12], [51.05, -114.07], [53.55, -113.49]],
        ['Eastern Canada', [43.65, -79.38], [45.5, -73.57], [45.42, -75.7], [44.65, -63.58]],
      ],
      AU: [
        ['Western Australia', [-31.95, 115.86]],
        ['Eastern Australia', [-33.87, 151.21], [-37.81, 144.96], [-27.47, 153.03], [-34.93, 138.6], [-12.46, 130.84]],
      ],
    };
    function km(a, b) {   // great-circle distance
      var D = Math.PI / 180, dLat = (b[0] - a[0]) * D, dLon = (b[1] - a[1]) * D;
      var h = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(a[0] * D) * Math.cos(b[0] * D) * Math.pow(Math.sin(dLon / 2), 2);
      return 12742 * Math.asin(Math.sqrt(h));
    }
    var nation = function (cc) { return REGIONS[cc] ? 'China' : country(cc); };
    function regionOf(p) {
      var table = AREAS[p.cc === 'HK' || p.cc === 'MO' ? 'CN' : p.cc];
      if (!table) return country(p.cc);
      var best = null, nearest = Infinity;
      table.forEach(function (region) {
        region.slice(1).forEach(function (anchor) {
          var d = km([p.lat, p.lon], anchor);
          if (d < nearest) { nearest = d; best = region[0]; }
        });
      });
      return best;
    }

    var byRegion = {}, regions = [];
    list.forEach(function (p) {
      p.at = project(p.lat, p.lon);
      if (p.at[1] > 409) return;
      var name = regionOf(p), r = byRegion[name];
      if (!r) regions.push(r = byRegion[name] = { name: name, nation: nation(p.cc), n: 0, list: [] });
      r.list.push(p);
      r.n += p.n;
    });

    // A region's marker stands on its busiest city (a row without a city has only
    // the country's default spot, in the Australian outback, say). Markers that
    // would overlap join, as on caozhijun.top: from the busiest down, a region
    // joins the first marker within NEAR of it, compared with that marker's first
    // region only, so no chains form.
    var NEAR = 2 * 4.6 + 2, groups = [];
    regions.sort(function (a, b) { return b.n - a.n; }).forEach(function (r) {
      r.list.sort(function (a, b) { return (b.city ? 1 : 0) - (a.city ? 1 : 0) || b.n - a.n; });
      var at = r.list[0].at;
      for (var i = 0; i < groups.length; i++) {
        var g = groups[i];
        if (Math.hypot(at[0] - g.at[0], at[1] - g.at[1]) < NEAR) { g.regions.push(r); g.n += r.n; return; }
      }
      groups.push({ at: at, n: r.n, regions: [r] });
    });

    function join(names) {
      return names.length < 2 ? names[0] : names.slice(0, -1).join(', ') + ' & ' + names[names.length - 1];
    }
    // "Sichuan Basin, China"; joined regions name their country once if they share
    // it ("Northeast & Southeast, United States"), each their own if not
    function describe(g) {
      var names = g.regions.map(function (r) { return r.name; }), of = g.regions[0].nation;
      var sameNation = g.regions.every(function (r) { return r.nation === of; });
      var title = sameNation
        ? join(names) + (names.some(function (n) { return n.indexOf(of) >= 0; }) ? '' : ', ' + of)
        : join(g.regions.map(function (r) { return r.name.indexOf(r.nation) >= 0 ? r.name : r.name + ', ' + r.nation; }));
      var places = [];
      g.regions.forEach(function (r) { places = places.concat(r.list); });
      places.sort(function (a, b) { return (b.city ? 1 : 0) - (a.city ? 1 : 0) || b.n - a.n; });
      var rows = places.map(function (p) {   // every place, busiest first
        var city = p.city || 'City unknown', from = nation(p.cc);
        return { name: !sameNation && city !== from ? city + ', ' + from : city, n: p.n, recent: isRecent(p) };
      });
      // a marker known only by its country has nothing to list
      if (places.length === 1 && !places[0].city) rows = [];
      return { title: title, total: visits(g.n), rows: rows };
    }

    // A white card like the page's others: the place or region in the headings'
    // blue with its total, then each place with a dot in its marker's shade and
    // its count (two columns past 8 places). Above the marker, or below it when
    // there is no room above in the map; kept inside the map's width (the map is
    // as wide as a phone's screen).
    function showTip(d, at) {
      tip.textContent = '';
      var head = document.createElement('span');
      head.className = 'visitor-map__head';
      head.innerHTML = '<strong></strong> <em></em>';
      head.firstChild.textContent = d.title;
      head.lastChild.textContent = d.total;
      tip.appendChild(head);
      if (d.rows.length) {
        var rows = document.createElement('span');
        rows.className = 'visitor-map__rows' + (d.rows.length > 8 ? ' is-wide' : '');
        d.rows.forEach(function (r) {
          var dot = document.createElement('i'), name = document.createElement('span'), n = document.createElement('b');
          dot.style.background = shade(r.n);
          if (r.recent) dot.className = 'is-recent';
          name.textContent = r.name;
          n.textContent = r.n;
          rows.appendChild(dot);
          rows.appendChild(name);
          rows.appendChild(n);
        });
        tip.appendChild(rows);
      }
      tip.hidden = false;
      var w = map.clientWidth, x = at[0] / 900 * w, y = at[1] / 409 * map.clientHeight, half = tip.offsetWidth / 2;
      tip.classList.toggle('is-below', y - tip.offsetHeight - 12 < 0);
      tip.style.left = Math.max(half, Math.min(w - half, x)) + 'px';
      tip.style.top = y + 'px';
    }

    // the busiest last, on top where markers come close
    groups.sort(function (a, b) { return a.n - b.n; }).forEach(function (g) {
      var dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('cx', g.at[0].toFixed(1));
      dot.setAttribute('cy', g.at[1].toFixed(1));
      dot.setAttribute('r', '4.6');
      dot.style.fill = shade(g.n);
      if (g.regions.some(function (r) { return r.list.some(isRecent); })) {
        var halo = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        halo.setAttribute('class', 'visitor-map__halo');
        halo.setAttribute('cx', g.at[0].toFixed(1));
        halo.setAttribute('cy', g.at[1].toFixed(1));
        halo.setAttribute('r', '8.6');
        svg.insertBefore(halo, svg.firstChild);   // under every marker
      }
      var d = describe(g);
      dot.addEventListener('mouseenter', function () { showTip(d, g.at); });
      dot.addEventListener('mouseleave', function () { tip.hidden = true; });
      svg.appendChild(dot);
    });
    places = list;
    map.setAttribute('aria-label', 'Visitor map: visits from ' + places.length + ' places');
    map.hidden = false;
  }
})();

/* Email links (_includes/email-link.html): the address is not in the page, where
   spam harvesters read it. Each link carries its two halves, reversed; a click
   joins them and shows the address in a small card under the link, with a button
   to copy it (many visitors have no mail app for the mailto link). The card
   closes on a click elsewhere, Escape, or a second click on the link. */
(function () {
  var links = document.querySelectorAll('.js-mail');
  if (!links.length) return;
  var flip = function (s) { return (s || '').split('').reverse().join(''); };
  var COPY = '<i class="fas fa-copy" aria-hidden="true"></i> Copy';
  var DONE = '<i class="fas fa-check" aria-hidden="true"></i> Copied';
  var card = document.createElement('span');
  card.className = 'mail-pop';
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', 'Email address');
  card.innerHTML = '<a class="mail-pop__addr"></a><button type="button" class="mail-pop__copy"></button>';
  var addr = card.firstChild, copy = card.lastChild, owner = null, reset = 0;

  function close(refocus) {
    if (!owner) return;
    owner.setAttribute('aria-expanded', 'false');
    if (refocus) owner.focus();
    card.remove();
    owner = null;
  }

  function open(link) {
    var mail = flip(link.dataset.u) + '@' + flip(link.dataset.d);
    addr.textContent = mail;
    addr.href = 'mailto:' + mail;
    copy.innerHTML = COPY;
    copy.classList.remove('is-done');
    // Under the link, inside the window (on a phone the link can sit near an
    // edge, or in a row of icons): the card hangs from its holder, centered, and
    // --shift moves it, --arrow points its arrow back at the link. It is measured
    // while fixed and hidden first, since even a moment past the edge widens the
    // page on a phone (and the window then reads wider too).
    var holder = link.closest('.mail-anchor, li');
    var scale = pageScale(), width = document.documentElement.clientWidth;
    card.style.cssText = 'position: fixed; left: 0; top: 0; visibility: hidden; animation: none';
    holder.appendChild(card);
    var px = function (r) { return (r.left + r.right) / 2 / scale.rectPerWindow; };
    var w = card.getBoundingClientRect().width / scale.rectPerWindow;
    var at = px(link.getBoundingClientRect()), base = px(holder.getBoundingClientRect());
    var center = Math.min(Math.max(at, 8 + w / 2), width - 8 - w / 2);
    card.style.cssText = '--shift: ' + (center - base) / scale.zoom + 'px; --arrow: ' + (at - center) / scale.zoom + 'px';
    link.setAttribute('aria-expanded', 'true');
    owner = link;
  }

  Array.prototype.forEach.call(links, function (link) {
    link.addEventListener('click', function (e) {
      e.preventDefault();
      if (owner === link) return close();
      close();
      open(link);
    });
  });

  copy.addEventListener('click', function () {
    function done() {
      copy.innerHTML = DONE;
      copy.classList.add('is-done');
      clearTimeout(reset);
      reset = setTimeout(function () { copy.innerHTML = COPY; copy.classList.remove('is-done'); }, 1800);
    }
    function select() {   // no clipboard access: select the address for Cmd/Ctrl+C
      var range = document.createRange();
      range.selectNodeContents(addr);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(addr.textContent).then(done, select);
    else select();
  });

  // by the path at the time of the click: Copy swaps its icon, so the clicked
  // icon is no longer in the card by the time the click gets here
  document.addEventListener('click', function (e) {
    var path = e.composedPath ? e.composedPath() : [e.target];
    if (owner && path.indexOf(card) < 0 && path.indexOf(owner) < 0) close();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') close(true);
  });
})();

/* Justified text, set the way TeX sets it (Knuth & Plass): the line breaks of
   a whole block are chosen together, by dynamic programming, so that its lines
   give as little and as evenly as possible. A browser breaks greedily, one
   line at a time: left-aligned, that leaves a ragged right edge (on a phone,
   gaps of 50-90px); justified, a line here and there whose spaces gape, and a
   last line of one word.
   A phone's line holds only five to eight spaces, too few to take up the slack
   alone, and its words are long next to it. So, as in TeX and InDesign:
   - the letters give a little too: a loose line opens them by up to 0.03em, a
     tight one closes them and its spaces slightly (so it can take one more
     word);
   - a long lowercase word may be hyphenated (hyphenateEn, in hyphen-en-us.js),
     at a price: only where that clearly evens out the lines, never on two
     lines running or on the last but one, never a name (capitalized);
   - an author list may end a line inside a name ("Yiqi / Lin"), at a price:
     a phone's line holds two or three names, and kept whole they left 60px
     empty on average, up to 190. Never inside the user's own name, and never
     so that a surname stands alone on the last line;
   - a line that would still need its spaces more than 50% wider ends a little
     short instead (left-aligned), since holes between words look worse;
   - a title fills its lines in turn, instead of splitting into lines of equal
     length (text-wrap: balance left a wide title that was 34px too long as two
     half lines). It is set at its natural spacing, stretched only where a touch
     of it reaches the edge, or squeezed a little to stay on one line; if need
     be it breaks after a hyphen of its own ("Vision-Language- / Action");
   - a tight line next to a loose one costs extra (TeX's fitness classes);
   - the last line is not a short lone word: "Kuaishou." may stand alone,
     "Shou." costs about as much as a 40px gap at the end of a line.
   Some blocks still cannot be set well at some widths (few spaces, long names
   that may not break): the costs below decide which flaw is the least.
   How: set the block on one line and measure where every space and possible
   hyphen falls; choose the breaks; turn every other breakable space into a
   no-break space (U+00A0) and put a soft hyphen (U+00AD) at a chosen hyphen,
   so the chosen breaks are the only places left to break; set each line's
   spacing on spans around its text (span.kp-l), and let the browser justify
   what is left. If the lines do not come out as planned, the block is put
   back as it was and keeps the CSS fallback (left-aligned, text-wrap:
   pretty). Redone when the width changes and when the fonts arrive; blocks
   hidden until then (older news, papers under another tab or topic) are set
   as they show. Compound words ("robot-use") are unbreakable outside titles
   (span.nobr, above). */
(function () {
  if (!document.createRange || !window.Map || !window.Set) return;

  var TITLE = '.pub-title, .pub-list li > strong';
  var SEL = TITLE + ', .bio-card > p, .news-card li, .pub-summary, .authors, .info-card:not(.bio-card) li';
  // How far a line may give per unit of TeX's adjustment ratio r (r = 1 is
  // loose, -1 the tightest allowed): spaces stretch by half their width (as in
  // TeX) and shrink by a quarter; letters open by 0.02em and close by 0.01em.
  var SPACE_ST = 0.5, SPACE_SH = 0.25, LETTER_ST = 0.02, LETTER_SH = 0.01;
  // Past r 1 for its spaces and 1.5 for its letters, a line stops stretching
  // and ends short (a <br> ends it, so the browser does not justify it); GAP
  // prices the gap at its end, per em squared.
  var SPACE_MAX = 1, LETTER_MAX = 1.5, GAP = 1.5e5;
  var CLASH = 1e5;       // a tight line next to a loose one (TeX's adjdemerits)
  var HYPHEN = 3e4;      // demerits for a hyphenated line,
  var HYPHENS = 1e6;     // and for two in a row,
  var LAST_HYPHEN = 1e5; // or for the line before the last
  var MIN_WORD = 6;      // shortest word to hyphenate
  var NAME = 3e4;        // a line that ends inside an author's name,
  var SURNAME = 2e6;     // and leaves its last word alone on the last line
  var COMPOUND = 1e6;    // a title's line that ends after a hyphen of its own
  var CUT_SHORT = 2e6;   // and is left short besides ("Multi-" and a gap);
  var TITLE_MAX = 0.6;   // a title's line stretches this far at most, and only if
                         // that fills it: bold type shows its spacing more
  var TITLE_LONE = 1e7;  // a title's last line of one word;
  var TITLE_GAP = 5e7;   // the gap at a title's line end, per share of the line squared
  var LONE = 2e5;        // a last line of one word (or one unbreakable name);
  var SHORT = 6;         // shorter than this many em, it costs up to
  var SCRAP = 2.5e6;     // this much more ("Shou." alone is worse than "Kuaishou.")
  var NBSP = '\u00a0', SHY = '\u00ad';
  var MARK = /[\u0300-\u036f\ufe0e\ufe0f\u200d\udc00-\udfff]/;   // no letter of their own
  var WORD = /[A-Za-z0-9\u00c0-\u024f'\u2019]/;
  var done = [];         // what was changed, to put back

  // The block's text nodes in order, and its atomic pieces (images, inline
  // blocks such as the news date on a phone), skipping what is hidden or
  // placed outside the lines (the news date on wide screens, the email card).
  // Null if the block holds a <br> of its own. An author's name (span.au) may
  // break here, though the CSS keeps it whole until the block is set; the
  // user's own (<u>) never does.
  function pieces(el) {
    var out = [], ok = true;
    (function walk(node, wraps, name) {
      for (var k = node.firstChild; k; k = k.nextSibling) {
        if (k.nodeType === 3) { out.push({ text: k, wraps: wraps, name: name }); continue; }
        if (k.nodeType !== 1) continue;
        var cs = getComputedStyle(k);
        if (cs.display === 'none' || cs.position === 'absolute' || cs.position === 'fixed') continue;
        if (k.tagName === 'BR') {
          if (!k.classList.contains('kp-br')) ok = false;
          if (k.classList.contains('kp-cut')) out.push({ cut: true });
          continue;
        }
        if (k.tagName === 'IMG' || /^inline-/.test(cs.display)) { out.push({ atom: k }); continue; }
        if (k.tagName === 'U') walk(k, false, false);
        else if (name || k.classList.contains('au')) walk(k, true, true);
        else walk(k, wrapMode(cs), false);
      }
    })(el, wrapMode(getComputedStyle(el)), false);
    return ok ? out : null;
  }
  function wrapMode(cs) {
    return (cs.textWrapMode || (/^(nowrap|pre)$/.test(cs.whiteSpace) ? 'nowrap' : 'wrap')) !== 'nowrap';
  }

  // The block as content and breaks. A space is a run of collapsible white
  // space (breakable unless under white-space: nowrap) or one U+00A0; a soft
  // hyphen counts as a breakable space of no width. Each records the content
  // just before and after it ([text node, index] or [element]) and the letters
  // before it (letter-spacing falls on each). With measure, also the points
  // inside words where a line may end: hys, each with the index of the next
  // space: where a hyphen may go, and in titles after a hyphen that is there
  // (own: "Vision-Language-|Action").
  function collect(el, measure) {
    var list = pieces(el);
    if (!list) return null;
    var hyphenate = measure && typeof window.hyphenateEn === 'function';
    var title = measure && el.matches(TITLE);
    var tokens = [], units = 0, hys = [], spaces = 0, word = null;
    function endWord() {
      if (!word) return;
      var w = word;
      word = null;
      if (w.mixed || w.text.length < MIN_WORD || !/^[a-z]+$/.test(w.text)) return;
      window.hyphenateEn(w.text).forEach(function (k) {
        hys.push({ ref: [w.node, w.start + k], u: w.u + k, s: spaces });
      });
    }
    list.forEach(function (p) {
      if (p.atom) { endWord(); tokens.push({ ref: [p.atom], end: [p.atom] }); return; }
      if (p.cut) { tokens.push({ brk: true, chars: [] }); return; }
      var node = p.text, s = node.data;
      for (var i = 0; i < s.length; i++) {
        var c = s.charAt(i), last = tokens[tokens.length - 1];
        if (hyphenate && WORD.test(c)) {
          if (!word) word = { node: node, start: i, u: units, text: '', mixed: !p.wraps };
          if (word.node !== node) word.mixed = true;
          word.text += c;
        } else if (c !== SHY) {
          endWord();
        }
        if (c === ' ' || c === '\n' || c === '\t' || c === '\r') {
          if (last && last.run) { last.chars.push([node, i]); continue; }
          tokens.push({ run: true, brk: p.wraps, name: p.name, chars: [[node, i]], u: units++ });
          spaces++;
        } else if (c === NBSP) {
          tokens.push({ brk: false, chars: [[node, i]], u: units++ });
          spaces++;
        } else if (c === SHY) {
          tokens.push({ brk: p.wraps, shy: true, chars: [[node, i]], u: units });
          spaces++;
        } else {
          if (!MARK.test(c)) units++;
          if (c === '-' && title && /[^-]{3}$/.test(s.slice(0, i)) && /^[^-]{3}/.test(s.slice(i + 1))) {
            hys.push({ ref: [node, i + 1], u: units, s: spaces, own: true });
          }
          if (last && last.ref && last.node === node) last.end = [node, i];
          else tokens.push({ ref: [node, i], end: [node, i], node: node });
        }
      }
    });
    endWord();
    // only spaces between two pieces of content count: those at either end collapse
    var glues = [], prev = null, pending = [], first = null, lead = 0;
    tokens.forEach(function (t) {
      if (t.chars) { if (prev) pending.push(t); else lead++; return; }
      if (!first) first = t.ref;
      pending.forEach(function (g) { g.prev = prev; g.next = t.ref; glues.push(g); });
      pending = [];
      prev = t.end;
    });
    hys.forEach(function (h) { h.s -= lead; });
    return first && { el: el, glues: glues, hys: hys, first: first, last: prev, units: units };
  }

  var range = document.createRange();
  function rect(ref) {
    if (ref.length === 1) return ref[0].getBoundingClientRect();
    range.setStart(ref[0], ref[1]);
    range.setEnd(ref[0], ref[1] + 1);
    return range.getBoundingClientRect();
  }

  // For measuring, each space in a text node of its own, and the content
  // between them: Safari rounds the ends of a range inside a text node to whole
  // pixels, which is up to 2px off a line, but not those of a whole node. The
  // spaces are the no-break ones they will be (Safari kerns letters with a
  // plain space only). cut maps a text node to its text and its parts.
  function slice(b, cut) {
    var at = new Map();
    function mark(node, i, text) {
      if (!at.has(node)) at.set(node, {});
      if (text !== undefined || !(i in at.get(node))) at.get(node)[i] = text;
    }
    b.glues.forEach(function (g) {
      g.chars.forEach(function (ch, j) {
        mark(ch[0], ch[1], g.brk && !g.shy ? (j ? '' : NBSP) : ch[0].data.charAt(ch[1]));
        mark(ch[0], ch[1] + 1);
      });
    });
    b.hys.forEach(function (y) { if (y.own) mark(y.ref[0], y.ref[1]); });
    at.forEach(function (marks, node) {
      var data = node.data, parts = [], prev = node;
      marks[0] = marks[0];
      Object.keys(marks).map(Number).sort(function (x, y) { return x - y; }).forEach(function (i, n, all) {
        if (i >= data.length) return;
        var text = marks[i] !== undefined ? marks[i] : data.slice(i, n + 1 < all.length ? all[n + 1] : data.length);
        if (n) prev = prev.parentNode.insertBefore(document.createTextNode(text), prev.nextSibling);
        else node.data = text;
        parts.push({ start: i, node: prev });
      });
      cut.set(node, { data: data, parts: parts });
    });
  }
  function part(cut, ref) {   // where [text node, index] is now
    var c = cut.get(ref[0]);
    if (!c) return ref;
    for (var i = c.parts.length - 1; c.parts[i].start > ref[1]; i--);
    return [c.parts[i].node, ref[1] - c.parts[i].start];
  }
  function whole(cut, ref) {  // the rect of the part (or element) a ref is in
    if (ref.length === 1) return rect(ref);
    range.selectNodeContents(part(cut, ref)[0]);
    return range.getBoundingClientRect();
  }

  // The content box, in the units of getBoundingClientRect (zoomed pixels in
  // Chrome when the page is zoomed, see pageScale): k is those per CSS pixel.
  function frame(el) {
    var r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    var k = el.offsetWidth ? r.width / el.offsetWidth : 1;
    var bl = parseFloat(cs.borderLeftWidth), pl = parseFloat(cs.paddingLeft), pr = parseFloat(cs.paddingRight);
    return { k: k, left: r.left + (bl + pl) * k, width: (el.clientWidth - pl - pr) * k,
             fs: parseFloat(cs.fontSize) * k, line: (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.6) * k };
  }

  // How a line of natural width w, holding spaces of total width S and u
  // letters, fills the width W: its adjustment ratio r, the ratios its spaces
  // (rs) and letters (rl) take, the gap left at its end, and its badness (TeX:
  // 100 |r|^3) and the gap's price. Null if it cannot shrink enough.
  function fit(b, w, S, u, W) {
    var s = W - w, le = b.fs * u;
    if (s < 0) {
      var Z = SPACE_SH * S + LETTER_SH * le;
      var r = Z > 0 ? s / Z : -Infinity;
      return r < -1 ? null : { r: r, rs: r, rl: r, gap: 0, bad: -100 * r * r * r, extra: 0 };
    }
    var Y = SPACE_ST * S + LETTER_ST * le;
    if (!(Y > 0)) return { r: 0, rs: 0, rl: 0, gap: s, bad: 0, extra: GAP * Math.pow(s / b.fs, 2) };
    r = s / Y;
    if (b.title && r > TITLE_MAX) return { r: 0, rs: 0, rl: 0, gap: s, bad: 0, extra: 0 };
    var rs = r, rl = r, gap = 0;
    if (r > SPACE_MAX) {   // the spaces at their widest; the letters open further, then a gap
      rs = SPACE_MAX;
      rl = le > 0 ? (s - SPACE_MAX * SPACE_ST * S) / (LETTER_ST * le) : 0;
      if (rl > LETTER_MAX || !(le > 0)) {
        rl = le > 0 ? LETTER_MAX : 0;
        gap = s - SPACE_MAX * SPACE_ST * S - rl * LETTER_ST * le;
      }
    }
    var m = Math.max(rs, rl);
    return { r: r, rs: rs, rl: rl, gap: gap, bad: 100 * m * m * m, extra: GAP * Math.pow(gap / b.fs, 2) };
  }

  // The breaks, by dynamic programming over the places a line may end (a
  // breakable space, or a hyphen inside a word): a line costs (10 + badness)^2
  // plus its penalties, so one very loose line costs more than several
  // slightly loose ones. A last line costs nothing as long as it fits at its
  // natural width, unless it is a lone word or a scrap.
  function plan(b) {
    var g = b.glues, n = g.length, W = b.width - 1.5 * b.k;   // to spare, for rounding
    var pre = [0], brk = [0];
    for (var i = 0; i < n; i++) {
      pre.push(pre[i] + g[i].x1 - g[i].x0);
      brk.push(brk[i] + (g[i].brk ? 1 : 0));
    }
    // ends: where the line ends (x), where the next begins (x2), the letters
    // before each (u, u2), the spaces before each (s, s2)
    var pts = [{ x2: b.left, u2: 0, s2: 0 }];
    var hys = b.hys.slice(), h = 0;
    for (i = 0; i <= n; i++) {
      for (; h < hys.length && hys[h].s === i; h++) {
        var y = hys[h];
        pts.push(y.own ? { hy: y, own: true, x: y.x, x2: y.x, u: y.u, u2: y.u, s: i, s2: i }
                       : { hy: y, x: y.x + b.hyphen, x2: y.x, u: y.u + 1, u2: y.u, s: i, s2: i });
      }
      if (i < n && g[i].brk) pts.push({ glue: i, name: g[i].name, x: g[i].x0, x2: g[i].x1, u: g[i].u, u2: g[i].u + 1, s: i, s2: i + 1 });
    }
    pts.push({ end: true, x: b.x1, u: b.units, s: n });
    // as in TeX, the best way to reach each break is kept for each class of
    // the line that ends there (tight, decent, loose, very loose), since a
    // line that differs from the one before by more than a class costs CLASH
    function cls(f) { return f.r < -0.5 ? 0 : f.r <= 0.5 ? 1 : f.r <= 1 && !f.gap ? 2 : 3; }
    var best = [[Infinity, 0, Infinity, Infinity]], from = [[]], how = [[]];
    for (var jj = 1; jj < pts.length; jj++) {
      var p = pts[jj], last = !!p.end;
      best[jj] = [Infinity, Infinity, Infinity, Infinity]; from[jj] = []; how[jj] = [];
      for (var ii = jj - 1; ii >= 0; ii--) {
        var a = pts[ii], w = p.x - a.x2;
        var S = pre[p.s] - pre[a.s2], u = p.u - a.u2;
        if (w - W > SPACE_SH * S + LETTER_SH * b.fs * u) break;   // and longer still further back
        var f = last && w <= W ? { r: 0, rs: 0, rl: 0, gap: 0, bad: 0, extra: 0 } : fit(b, w, S, u, W);
        if (!f || (p.hy && !p.own && f.gap > 0.5 * b.k)) continue;   // a hyphenated line is never left short
        var extra = b.title ? TITLE_GAP * Math.pow(f.gap / W, 2) : f.extra;
        var d = (10 + f.bad) * (10 + f.bad) + extra, c = cls(f);
        if (p.own && f.gap > 0.5 * b.k) d += CUT_SHORT;
        if (p.hy) d += (p.own ? COMPOUND : HYPHEN) + (a.hy ? HYPHENS : 0);
        if (p.name) d += NAME;
        if (last && ii > 0) {
          if (a.hy && !a.own) d += LAST_HYPHEN;
          if (brk[n] - brk[a.s2] === 0) d += b.title ? TITLE_LONE : LONE + (a.name ? SURNAME : 0);
          var under = 1 - w / (SHORT * b.fs);
          if (under > 0) d += SCRAP * under * under;
        }
        for (var ca = 0; ca < 4; ca++) {
          if (best[ii][ca] === Infinity) continue;
          var t = best[ii][ca] + d + (Math.abs(c - ca) > 1 ? CLASH : 0);
          if (t < best[jj][c]) { best[jj][c] = t; from[jj][c] = [ii, ca]; how[jj][c] = f; }
        }
      }
    }
    var z = pts.length - 1, cz = 0;
    for (var k = 1; k < 4; k++) if (best[z][k] < best[z][cz]) cz = k;
    if (best[z][cz] === Infinity) return null;
    var cut = {}, hyph = [], lines = [];
    for (jj = z; jj > 0;) {
      var back = from[jj][cz], e = pts[jj], s = pts[back[0]], f2 = how[jj][cz], count = e.s - s.s2;
      lines.unshift({ r: f2.r, rs: f2.rs, rl: f2.rl, gap: f2.gap > 0.5 * b.k, cut: !!e.own, count: count, space: count > 0 ? (pre[e.s] - pre[s.s2]) / count : 0 });
      if (e.glue !== undefined) cut[e.glue] = true;
      if (e.hy) hyph.push(e.hy);
      jj = back[0]; cz = back[1];
    }
    return { cut: cut, hyph: hyph, lines: lines };
  }

  // Set the plan: no-break spaces, soft hyphens, the text split at the breaks,
  // each line's text in a span with its spacing. Records how to undo it.
  function apply(b, p) {
    var rec = { el: b.el, data: new Map(), splits: [], spans: [], brs: [] };
    var edits = new Map();
    function edit(node, i, text) {
      if (!edits.has(node)) edits.set(node, {});
      edits.get(node)[i] = text;
    }
    b.glues.forEach(function (g, i) {
      if (!g.brk || p.cut[i]) return;
      g.chars.forEach(function (ch, j) { edit(ch[0], ch[1], j ? '' : NBSP); });
    });
    p.hyph.forEach(function (y) { if (!y.own) edit(y.ref[0], y.ref[1], SHY + y.ref[0].data.charAt(y.ref[1])); });
    edits.forEach(function (map, node) {
      rec.data.set(node, node.data);
      var s = node.data, out = '';
      for (var i = 0; i < s.length; i++) out += i in map ? map[i] : s.charAt(i);
      node.data = out;
    });

    // split each text node after a break (latest first, so earlier positions
    // in the same node hold)
    var c = collect(b.el, false), ends = new Set();
    function splitAt(node, i) {
      if (i < node.length) {
        var rest = node.splitText(i);
        rec.splits.push([node, rest]);
        if (ends.has(node)) ends.add(rest);   // it ended a later line: now its rest does
      }
      ends.add(node);
    }
    var breaks = c.glues.filter(function (g) { return g.brk; });
    for (var i = breaks.length - 1; i >= 0; i--) {
      var ch = breaks[i].chars[0];
      splitAt(ch[0], ch[1] + 1);
    }
    // (a compound word is in a text node of its own, which the above leaves as it is)
    for (i = p.hyph.length - 1; i >= 0; i--) {
      var y = p.hyph[i];
      if (y.own) splitAt(y.ref[0], y.ref[1]);
    }

    var line = 0, fs = parseFloat(getComputedStyle(b.el).fontSize) * b.k;
    pieces(b.el).forEach(function (piece) {
      var L = p.lines[line], node = piece.text;
      if (node && L && L.r) {
        // shrinking: letters and spaces both; stretching: the letters, and the
        // browser stretches the spaces to fill (or, on a line left short, the
        // spaces too, as far as they go; on one a <br> cuts after a hyphen, all
        // the way, less a hair). On top of any spacing the text already has
        // (the Biography's tracking).
        var ls, ws = 0;
        if (L.r < 0) { ls = L.r * LETTER_SH; ws = L.r * SPACE_SH * L.space / fs; }
        else { ls = L.rl * LETTER_ST; if (L.gap || L.cut) ws = L.rs * SPACE_ST * L.space / fs; }
        if (L.cut && !L.gap && L.count) ws += b.k / L.count / fs;   // most of the 1.5px plan() spares
        var cs = getComputedStyle(node.parentNode);
        var span = document.createElement('span');
        span.className = 'kp-l';
        span.style.letterSpacing = 'calc(' + (parseFloat(cs.letterSpacing) || 0) + 'px + ' + ls.toFixed(4) + 'em)';
        if (ws) span.style.wordSpacing = 'calc(' + (parseFloat(cs.wordSpacing) || 0) + 'px + ' + ws.toFixed(4) + 'em)';
        node.parentNode.insertBefore(span, node);
        span.appendChild(node);
        rec.spans.push(span);
      }
      if (node && ends.has(node)) {
        if (L && (L.gap || L.cut)) {
          var br = document.createElement('br');
          br.className = L.cut ? 'kp-br kp-cut' : 'kp-br';
          node.parentNode.insertBefore(br, node.nextSibling);
          rec.brs.push(br);
        }
        line++;
      }
    });
    b.el.classList.add('kp');
    return rec;
  }

  function undo(rec) {
    rec.brs.forEach(function (br) { br.parentNode.removeChild(br); });
    for (var i = rec.spans.length - 1; i >= 0; i--) {
      var span = rec.spans[i];
      while (span.firstChild) span.parentNode.insertBefore(span.firstChild, span);
      span.parentNode.removeChild(span);
    }
    for (i = rec.splits.length - 1; i >= 0; i--) {
      rec.splits[i][0].data += rec.splits[i][1].data;
      rec.splits[i][1].parentNode.removeChild(rec.splits[i][1]);
    }
    rec.data.forEach(function (data, node) { node.data = data; });
    rec.el.classList.remove('kp');
  }

  function undoAll() {
    for (var i = done.length - 1; i >= 0; i--) undo(done[i]);
    done = [];
  }

  // Did the browser break exactly where planned? Walk the breaks in order: the
  // content on either side of a kept space shares a line; a break starts a new
  // line at the left edge. A break anywhere else shows as content off its line.
  function check(b, p) {
    var c = collect(b.el, false);
    if (!c) return false;
    var f = frame(b.el), tol = f.line * 0.4, lines = 1;
    function mid(ref) { var r = rect(ref); return (r.top + r.bottom) / 2; }
    var y = mid(c.first);
    for (var i = 0; i < c.glues.length; i++) {
      var g = c.glues[i];
      if (Math.abs(mid(g.prev) - y) > tol) return false;
      var y2 = mid(g.next);
      if (g.brk) {
        if (!(y2 > y + tol) || Math.abs(rect(g.next).left - f.left) > 2 * f.k) return false;
        y = y2;
        lines++;
      } else if (Math.abs(y2 - y) > tol) {
        return false;
      }
    }
    return Math.abs(mid(c.last) - y) <= tol && lines === p.lines.length;
  }

  // Set every block on the page, or with more, only those not set yet (hidden
  // at the time: older news, papers under another tab or topic).
  function run(more) {
    if (!more) undoAll();
    var blocks = [];
    Array.prototype.forEach.call(document.querySelectorAll(SEL), function (el) {
      if (el.classList.contains('kp') || !el.getClientRects().length) return;
      var c = collect(el, true);
      if (c) c.title = el.matches(TITLE);
      if (c && c.glues.some(function (g) { return g.brk; })) blocks.push(c);
    });
    // measure every block set on one line, all at once (one layout), with a
    // hyphen at its end to measure that too
    var cut = new Map();
    blocks.forEach(function (b) {
      slice(b, cut);
      b.el.classList.add('kp-measure');
      b.probe = b.el.appendChild(document.createElement('span'));
      b.probe.textContent = '-';
    });
    blocks.forEach(function (b) {
      var f = frame(b.el);
      b.k = f.k; b.left = f.left; b.width = f.width; b.fs = f.fs;
      b.x1 = whole(cut, b.last).right;
      b.hyphen = b.probe.getBoundingClientRect().width;
      b.ok = b.glues.every(function (g) {
        for (var i = 0; i < g.chars.length; i++) {
          var r = whole(cut, g.chars[i]);
          if (r.width > 0) { g.x0 = r.left; g.x1 = r.right; return true; }
        }
        return false;
      });
      b.hys.forEach(function (y) { y.x = y.own ? whole(cut, y.ref).left : rect(part(cut, y.ref)).left; });
    });
    blocks.forEach(function (b) {
      b.el.removeChild(b.probe);
      b.el.classList.remove('kp-measure');
    });
    cut.forEach(function (c, node) {
      c.parts.forEach(function (p) { if (p.node !== node) p.node.parentNode.removeChild(p.node); });
      node.data = c.data;
    });

    var set = [];
    blocks.forEach(function (b) {
      if (!b.ok || b.x1 - b.left <= b.width - 1.5 * b.k) return;   // one line: nothing to do
      var p = plan(b);
      if (p) set.push([b, p, apply(b, p)]);
    });
    // check (one layout), and put back any block that broke otherwise
    set.forEach(function (s) {
      if (check(s[0], s[1])) done.push(s[2]);
      else undo(s[2]);
    });
  }

  var width = '', timer = 0;
  function key() { return document.documentElement.clientWidth + '/' + pageScale().zoom; }
  function later() {
    clearTimeout(timer);
    timer = setTimeout(function () { width = key(); run(); }, 120);
  }
  window.addEventListener('resize', function () {
    if (key() === width) return;   // a phone fires resize as its address bar slides
    undoAll();
    later();
  });
  // blocks that show up later (the tabs and topics hide papers, the news button
  // opens the card): set before the browser paints them
  if (window.MutationObserver) {
    var shown = new MutationObserver(function () { if (width) run(true); });
    var papers = document.querySelector('.pub-list'), news = document.querySelector('.news-card');
    if (papers) shown.observe(papers, { attributes: true, attributeFilter: ['hidden'], subtree: true });
    if (news) shown.observe(news, { attributes: true, attributeFilter: ['class'] });
  }
  // first once the fonts are in, and again if one arrives later (a weight
  // that was not needed at first)
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { width = key(); run(); });
    if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', later);
  } else {
    later();
  }
})();

/* Reveal on scroll: blocks that start below the fold fade up as they come into
   view, in document order. Blocks already on screen are never hidden, so the
   first screen does not flash, and without this script nothing is hidden. */
(function () {
  if (!('IntersectionObserver' in window)) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var blocks = document.querySelectorAll(
    '.page__content > h1, .page__content > h2, .page__content > h3, .page__content > p,' +
    '.news-card, .pub-card, .pub-toolbar, .pub-list, .edu-card, .info-card, .visitor-map'
  );

  var observer = new IntersectionObserver(function (entries) {
    var shown = entries.filter(function (e) { return e.isIntersecting; });
    shown.sort(function (a, b) {
      return a.target.compareDocumentPosition(b.target) & 4 ? -1 : 1;
    });
    shown.forEach(function (e, i) {
      e.target.style.setProperty('--d', (i * 80) + 'ms');
      e.target.classList.add('in');
      observer.unobserve(e.target);
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });

  var fold = window.innerHeight * pageScale().rectPerWindow;
  Array.prototype.forEach.call(blocks, function (el) {
    if (el.getBoundingClientRect().top > fold) {
      el.classList.add('rise');
      observer.observe(el);
    }
  });
})();
