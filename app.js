// Week editor (Telegram Mini App). The plan arrives in the URL after "#", which
// browsers never send to a server; the result goes back through Telegram.sendData
// to the bot, which validates it before anything reaches Garmin.
"use strict";

const tg = window.Telegram && Telegram.WebApp;
// Inside Telegram the platform is "android", "ios", "tdesktop"...; in a plain browser "unknown".
// (initData can't be used for this: it is empty when the form is opened from a keyboard
// button, which is the only launch mode where sendData works.)
const inTelegram = !!(tg && tg.platform && tg.platform !== "unknown");
const KIND = { easy: "🏃 Изи", long: "🏃‍♂️ Лонг", club: "👟 Клубная", run: "🏃 Бег",
               strength: "🏋️ Силовая", rest: "😴 Отдых" };
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Telegram appends its own launch data to the fragment ("&tgWebAppData=..."), so the
// plan travels as a named parameter "p" and is kept for reloads inside the Mini App.
function planBlob() {
  // Telegram clients may replace the URL fragment with their own launch data, so the
  // bot sends the plan in the query string (?p=); the fragment is still accepted.
  const fromUrl = new URLSearchParams(location.search).get("p")
               || new URLSearchParams(location.hash.slice(1)).get("p");
  if (fromUrl) { try { sessionStorage.setItem("plan", fromUrl); } catch (e) {} return fromUrl; }
  try { return sessionStorage.getItem("plan") || ""; } catch (e) { return ""; }
}
function decode(blob) {
  const b64 = blob.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "===".slice((b64.length + 3) % 4));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
}

let plan;
try { plan = decode(planBlob()); } catch (e) {
  $("#app").innerHTML = '<p class="hint">Нет данных. Открой форму кнопкой из бота.</p>' +
    `<p class="hint">Диагностика: query ${location.search.length} симв., hash ${location.hash.length} симв.` +
    `${location.hash.includes("tgWebAppData") ? ", есть tgWebAppData" : ""}` +
    `${location.search.includes("p=") || location.hash.includes("p=") ? ", p= есть" : ", p= нет"}` +
    `; ${esc(String(e && e.message || e)).slice(0, 80)}</p>`;
  throw e;
}
// Working state, initialised from what the bot sent.
const days = plan.d.map((d) => ({
  o: d.o, c: d.o.length === 1 ? 0 : d.c,
  it: d.it.map((i) => ({ k: i.k, m: i.b ?? i.a ?? null, a: i.a, b: i.b, on: true,
                         z: Array.isArray(i.z) ? i.z.slice() : [2, 2] })),
}));
const exs = plan.e.map((e) => ({ ...e, on: true }));

// ---------------------------------------------------------------------------
function stepper(path, value, step, min, max) {
  return `<div class="step">
    <button data-step="${path}" data-d="${-step}" data-min="${min}" data-max="${max}">−</button>
    <input inputmode="decimal" data-path="${path}" data-min="${min}" data-max="${max}" value="${value ?? ""}">
    <button data-step="${path}" data-d="${step}" data-min="${min}" data-max="${max}">+</button></div>`;
}
function field(label, path, value, step, min, max) {
  return `<label class="f">${label}${stepper(path, value, step, min, max)}</label>`;
}

// Pulse zones: [lo, hi], [2, 2] = zone 2, [1, 2] = zones 1-2 together, [0, 0] = no target.
const hasZone = (it) => it.k !== "rest" && it.k !== "strength" && it.m !== null;
const zoneText = (z) => !z[0] ? "без пульса" : z[0] === z[1] ? `Z${z[0]}` : `Z${z[0]}–Z${z[1]}`;
// Tap a zone next to the selection to add it, an end of a range to drop it, any other to pick it alone.
function tapZone([lo, hi], n) {
  if (n === 0 || lo === 0) return [n, n];
  if (n === lo - 1) return [n, hi];
  if (n === hi + 1) return [lo, n];
  if (lo !== hi && n === lo) return [lo + 1, hi];
  if (lo !== hi && n === hi) return [lo, hi - 1];
  return [n, n];
}
function zoneRow(di, ii, z) {
  const btn = (n, label) => `<button data-zone="${di}.${ii}" data-z="${n}" class="${
    n === 0 ? (z[0] === 0 ? "on" : "") : (z[0] <= n && n <= z[1] ? "on" : "")}">${label}</button>`;
  return `<div class="zones"><span class="hint">Пульс: ${zoneText(z)}</span>
    <div class="seg">${btn(0, "—")}${[1, 2, 3, 4, 5].map((n) => btn(n, "Z" + n)).join("")}</div></div>`;
}

function strengthOn() { return days.some((d) => d.it.some((i) => i.k === "strength" && i.on)); }

function problems() {
  const out = [];
  days.forEach((d) => { if (d.c < 0) out.push(`Выбери день: ${d.o.map((o) => o[1]).join(" / ")}`); });
  if (strengthOn()) exs.forEach((e, i) => {
    if (e.on && !e.g) out.push(`Упражнение ${i + 1} «${e.n}»: выбери из каталога Garmin`);
  });
  return out;
}

function render() {
  const h = [`<h2>Неделя</h2>`];
  days.forEach((d, di) => {
    const label = d.c >= 0 ? d.o[d.c][1] : d.o.map((o) => o[1]).join(" / ");
    h.push(`<div class="card ${d.c < 0 ? "bad" : ""}"><div class="title">${esc(label)}</div>`);
    if (d.o.length > 1) {
      h.push(`<div class="seg">${d.o.map((o, oi) =>
        `<button data-day="${di}" data-opt="${oi}" class="${d.c === oi ? "on" : ""}">${esc(o[1])}</button>`).join("")}</div>`);
    }
    d.it.forEach((it, ii) => {
      const range = it.a && it.b && it.a !== it.b ? ` <span class="hint">(${it.a}-${it.b})</span>` : "";
      let ctl = "";
      if (it.k !== "rest" && it.k !== "strength" && it.m !== null)
        ctl = stepper(`d.${di}.${ii}`, it.m, 5, 5, 300);
      else if (it.k === "club") ctl = `<span class="hint">до Lap</span>`;
      const skip = it.k === "rest" ? "" :
        `<label class="toggle"><input type="checkbox" data-on="d.${di}.${ii}" ${it.on ? "checked" : ""}></label>`;
      h.push(`<div class="item ${it.on ? "" : "off"}"><span class="k">${KIND[it.k] || it.k}${range}</span>${ctl}${skip}</div>`);
      if (it.on && hasZone(it)) h.push(zoneRow(di, ii, it.z));
    });
    h.push(`</div>`);
  });

  if (exs.length && days.some((d) => d.it.some((i) => i.k === "strength"))) {
    h.push(`<h2>Силовая</h2>`);
    exs.forEach((e, i) => {
      const timed = e.sec != null;
      h.push(`<div class="card ${e.on ? "" : "off"} ${e.on && !e.g && strengthOn() ? "bad" : ""}">
        <div class="row"><div class="title">${i + 1}. ${esc(e.n)}</div>
          <label class="toggle"><input type="checkbox" data-on="e.${i}" ${e.on ? "checked" : ""}></label></div>
        <button class="garmin ${e.g ? "" : "missing"}" data-pick="${i}">${e.g ? "Garmin: " + esc(e.g) : "❓ Выбрать упражнение Garmin"}</button>
        ${e.on ? `<div class="grid">
          <div class="mode">
            <button data-mode="reps" data-i="${i}" class="${timed ? "" : "on"}">Повторы</button>
            <button data-mode="time" data-i="${i}" class="${timed ? "on" : ""}">Время</button></div>
          ${field("Подходы", `e.${i}.s`, e.s, 1, 1, 10)}
          ${timed ? field("Секунды", `e.${i}.sec`, e.sec, 5, 5, 600) : field("Повторы", `e.${i}.r`, e.r, 1, 1, 100)}
          ${field("Вес, кг", `e.${i}.kg`, e.kg, 2, 0, 300)}
          ${field("Отдых, с", `e.${i}.rest`, e.rest, 15, 0, 600)}
        </div>` : ""}</div>`);
    });
  }
  const p = problems();
  h.push(p.length ? `<div id="problems">${p.map(esc).join("<br>")}</div>`
                  : `<p class="hint">Пульс: нажми соседнюю зону, чтобы взять две подряд (например Z1–Z2); «—» — без пульса. После отправки тренировки появятся в календаре Garmin.</p>`);
  $("#app").innerHTML = h.join("");
  updateSend(p.length === 0);
}

// --- state updates -----------------------------------------------------------
function setPath(path, value) {
  const [kind, a, b] = path.split(".");
  if (kind === "d") days[+a].it[+b].m = value;
  else exs[+a][b] = value;
}
function getPath(path) {
  const [kind, a, b] = path.split(".");
  return kind === "d" ? days[+a].it[+b].m : exs[+a][b];
}
const clamp = (v, el) => Math.min(+el.dataset.max, Math.max(+el.dataset.min, v));

document.addEventListener("click", (ev) => {
  const b = ev.target.closest("button"); if (!b) return;
  if (b.dataset.step) {
    const v = (+getPath(b.dataset.step) || 0) + +b.dataset.d;
    setPath(b.dataset.step, clamp(v, b));
    tg?.HapticFeedback?.selectionChanged();
  } else if (b.dataset.zone) {
    const [a, c] = b.dataset.zone.split(".");
    const it = days[+a].it[+c];
    it.z = tapZone(it.z, +b.dataset.z);
    tg?.HapticFeedback?.selectionChanged();
  } else if (b.dataset.day) {
    days[+b.dataset.day].c = +b.dataset.opt;
  } else if (b.dataset.mode) {
    const e = exs[+b.dataset.i];
    if (b.dataset.mode === "time" && e.sec == null) { e.sec = 30; e.r = null; }
    if (b.dataset.mode === "reps" && e.sec != null) { e.r = 10; e.sec = null; }
  } else if (b.dataset.pick) {
    openPicker(+b.dataset.pick); return;
  } else return;
  render();
});
document.addEventListener("change", (ev) => {
  const el = ev.target;
  if (el.dataset.on) {
    const [kind, a, b] = el.dataset.on.split(".");
    if (kind === "d") days[+a].it[+b].on = el.checked; else exs[+a].on = el.checked;
    render();
  } else if (el.dataset.path) {
    commitInput(el);
    render();
  }
});
// Typed values must not depend on "change": on phones it fires only on blur, and in the
// Telegram WebView (iOS especially) tapping a button does not blur the field, so the
// send button used to read the old value. Keep state current while typing (no re-render,
// no clamping, so the caret and keyboard stay put); send() commits every field again.
function parseInput(el) { return parseFloat(el.value.replace(",", ".")); }
function commitInput(el) {
  const v = parseInput(el);
  setPath(el.dataset.path, isNaN(v) ? (el.dataset.path.endsWith(".kg") ? null : +el.dataset.min) : clamp(v, el));
}
document.addEventListener("input", (ev) => {
  const el = ev.target;
  if (!el.dataset || !el.dataset.path) return;
  const v = parseInput(el);
  if (!isNaN(v)) setPath(el.dataset.path, v);
});
function commitAllInputs() {
  const a = document.activeElement;
  if (a && a.dataset && a.dataset.path) a.blur();
  document.querySelectorAll("#app input[data-path]").forEach(commitInput);
}

// --- Garmin catalog picker -----------------------------------------------------
let catalog = null, pickFor = -1;
async function openPicker(i) {
  pickFor = i;
  $("#picker").hidden = false;
  $("#search").value = "";
  $("#search").focus();
  if (!catalog) {
    $("#results").innerHTML = '<li class="hint">Загружаю каталог…</li>';
    catalog = await (await fetch("exercises.json")).json();
  }
  showResults("");
}
function showResults(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const ql = words.join(" ");
  const rank = (n) => { const l = n.toLowerCase();
    return l === ql ? 0 : l.startsWith(ql) ? 1 : l.split(/[\s-]+/).some((w) => w.startsWith(words[0])) ? 2 : 3; };
  const hits = (words.length ? catalog.filter((n) => words.every((w) => n.toLowerCase().includes(w)))
                             : catalog)
    .map((n) => [rank(n), n.length, n]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map((x) => x[2]).slice(0, 80);
  const cur = exs[pickFor].g;
  $("#results").innerHTML = hits.length
    ? hits.map((n) => `<li data-name="${esc(n)}" class="${n === cur ? "cur" : ""}">${esc(n)}</li>`).join("")
    : '<li class="hint">Ничего не нашлось — попробуй другое слово.</li>';
}
$("#search").addEventListener("input", (ev) => catalog && showResults(ev.target.value));
$("#results").addEventListener("click", (ev) => {
  const li = ev.target.closest("li[data-name]"); if (!li) return;
  exs[pickFor].g = li.dataset.name;
  closePicker(); render();
});
function closePicker() { $("#picker").hidden = true; pickFor = -1; }
$("#picker-close").addEventListener("click", closePicker);

// --- send ---------------------------------------------------------------------
function payload() {
  return JSON.stringify({
    v: 1,
    d: days.map((d) => ({ c: d.c, it: d.it.map((i) => ({ m: i.m, on: i.on, z: i.z })) })),
    e: exs.map((e) => ({ g: e.g, s: e.s, r: e.r, sec: e.sec, kg: e.kg, rest: e.rest, on: e.on })),
  });
}
// --- diagnostics: shown only when the link has &debug=1; does not change behaviour ----
const DEBUG = new URLSearchParams(location.search).get("debug") === "1";
const diagLog = [];
function diag(msg) {
  diagLog.push(msg);
  if (!DEBUG) return;
  let el = $("#diag");
  if (!el) { el = document.createElement("pre"); el.id = "diag"; document.body.appendChild(el); }
  const keys = Object.keys(Object.fromEntries(new URLSearchParams(location.hash.slice(1))));
  el.textContent = [
    `platform=${tg && tg.platform} version=${tg && tg.version} inTelegram=${inTelegram}`,
    `bridge: proxy=${window.TelegramWebviewProxy !== undefined} notify=${!!(window.external && "notify" in window.external)} iframe=${window.parent !== window}`,
    `hash keys: ${keys.join(",") || "-"}`,
    ...diagLog,
  ].join("\n");
}

function send() {
  commitAllInputs();
  const p = problems();
  diag(`tap: problems=${p.length}`);
  if (p.length) { render(); return; }
  const data = payload();
  diag("sending: " + exs.filter((e) => e.on).map((e) =>
    `${e.s}x${e.sec != null ? e.sec + "s" : e.r}${e.kg ? " " + e.kg + "kg" : ""} r${e.rest}`).join(" | "));
  if (inTelegram) {
    $("#fallback-send").disabled = true; $("#fallback-send").textContent = "Отправляю…";
    try { tg.sendData(data); diag(`sendData called, ${data.length} bytes; waiting for Telegram to close the form`); }
    catch (e) { diag(`sendData ERROR: ${e && e.message}`); }
  } else {
    diag("not in Telegram -> sendData NOT called");
    console.log(data);
  }
}
function updateSend(ok) {
  // One send button, part of the page, so it works the same in every Telegram client.
  const fb = $("#fallback-send");
  fb.hidden = false; fb.disabled = !ok;
  fb.textContent = ok ? "Отправить в Garmin" : "Заполни отмеченное красным";
}
$("#fallback-send").addEventListener("click", send);
if (inTelegram) { tg.ready(); tg.expand(); }
diag("loaded");
render();
