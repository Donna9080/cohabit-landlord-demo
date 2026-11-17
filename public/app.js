// coHabit: screens switched by the address bar. Cloudflare serves index.html for
// every address, so refreshing any page works. Data comes from /api/* (src/index.js).
//
//   /                        Front page (public)
//   /privacy, /terms         Privacy policy and terms of use (public)
//   /listings                Active units, with place search, "Use my location" and a map, listing fields only (public)
//   /sample, /properties/<id>  Fictional sample dashboard (public, clearly labeled)
//   /welcome                 After Google sign-in: choose landlord or renter (once)
//   /account                 Your name, email, account type; delete my account
//   /landlord                Dashboard: a landlord's own units and recent requests
//   /landlord/units/new      Add a unit
//   /landlord/units/<id>     One unit: details and the renters interested in it
//   /landlord/units/<id>/edit  Edit or delete a unit
//   /assistant               Opens Vibe, the chat assistant, as a panel on Roommates (rooms and roommates that
//                            fit, with reasons)
//   /roommates               Roommates: For you (/roommates/for-you, a renter's matches) and Explore
//                            (/roommates/explore, profiles anyone may browse: the made-up ones in Demo mode),
//                            with "Ask Vibe" (the assistant beside the cards on laptops, full screen on phones)
//   /rooms                   Rooms for you: units that match a renter's saved preferences (Explore is /listings)
//   /requests/rooms, /requests/people  A renter's requests: landlords contacted; roommate requests and messages
//   /saved                   A renter's saved rooms and people
//   /preferences             A renter's match preferences (the questionnaire)
//   /renter, /demo/people    Old addresses: redirect to the pages above
//                            (Demo mode also turns Listings, Roommates, Rooms and Vibe to the made-up data)
//   /admin                   Read-only user list (admins only; enforced by the server)
//   /admin/import            Import external listings from an authorized source (admins only)
(function () {
  const app = document.getElementById("app");
  const brandSub = document.getElementById("brand-sub");
  const accountEl = document.getElementById("account");
  const navEl = document.getElementById("nav");
  const sample = (window.COHABIT_DATA && window.COHABIT_DATA.properties) || [];

  // ── Helpers ────────────────────────────────────────────────────────────────
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const icon = (name, size) =>
    `<svg class="icon" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const initials = (name) =>
    name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const money = (n) => "$" + Number(n).toLocaleString("en-US");
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const fmtDate = (ymd) => {
    const [y, m, d] = String(ymd).split("-").map(Number);
    return d ? `${MONTHS[m - 1]} ${d}, ${y}` : `${MONTHS[m - 1]} ${y}`;
  };
  const fmtJoined = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  };

  class ApiError extends Error {
    constructor(status, data) {
      super((data && data.message) || "Something went wrong. Please try again.");
      this.status = status;
      this.code = data && (data.error || data.code);
      this.field = data && data.field;
    }
  }

  async function api(path, { method = "GET", body } = {}) {
    let res;
    try {
      res = await fetch(path, {
        method,
        credentials: "same-origin",
        headers: body === undefined ? {} : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, { message: "Can't reach coHabit. Check your connection and try again." });
    }
    let data = null;
    try {
      data = await res.json();
    } catch {
      // Non-JSON error page; fall through with a generic message.
    }
    if (!res.ok) throw new ApiError(res.status, data);
    return data;
  }

  // ── Session ────────────────────────────────────────────────────────────────
  let me = { user: null, sessionExpired: false };
  async function loadMe() {
    try {
      me = await api("/api/me");
    } catch {
      me = { user: null, sessionExpired: false };
    }
    renderAccount();
  }

  async function signIn(next) {
    const callbackURL = "/welcome" + (next ? "?next=" + encodeURIComponent(next) : "");
    try {
      const data = await api("/api/auth/sign-in/social", { method: "POST", body: { provider: "google", callbackURL } });
      if (data && data.url) location.assign(data.url);
    } catch (e) {
      toast(e.message);
    }
  }

  async function signOut() {
    try {
      await api("/api/auth/sign-out", { method: "POST", body: {} });
    } catch {
      // Even if the server call fails, reload into a signed-out view.
    }
    me = { user: null, sessionExpired: false };
    renderAccount();
    navigate("/");
  }

  // Top bar: the same links on every page and every screen size. Renters' Rooms covers Listings (its Explore tab).
  function navItems() {
    const u = me.user;
    const items = [];
    if (u && u.accountType === "landlord") items.push(["/landlord", "Dashboard"]);
    else if (u && u.accountType === "renter") items.push(["/assistant", "Assistant"], ["/roommates", "Roommates"], ["/rooms", "Rooms"]);
    else if (u) items.push(["/welcome", "Get started"]);
    else items.push(["/roommates", "Roommates"]);
    if (!(u && u.accountType === "renter")) items.push(["/listings", "Listings"]);
    if (u && u.isAdmin) items.push(["/admin", "Admin"]);
    return items;
  }

  function renderAccount() {
    const u = me.user;
    const path = location.pathname.replace(/\/+$/, "") || "/";
    const current = (href) => (path === href || path.startsWith(href + "/") || (href === "/rooms" && path === "/listings") ? ' aria-current="page"' : "");
    navEl.innerHTML = navItems()
      .map(([href, label]) => `<a class="nav-item" href="${href}"${current(href)}>${label}</a>`)
      .join("");
    const feedback = `<button class="icon-top" type="button" data-action="survey-open" aria-haspopup="dialog" aria-label="Quick check-in: share feedback" title="Quick check-in"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><use href="#i-feedback" /></svg></button>`;
    accountEl.innerHTML = u
      ? `${feedback}<a class="nav-item who" href="/account"${current("/account")} title="Your account: ${esc(u.email)}"><span class="avatar avatar-sm" aria-hidden="true">${esc(initials(u.name || u.email))}</span><span class="who-name">${esc(u.name)}</span><span class="sr-only">Your account</span></a>
         <button class="btn btn-small btn-quiet" type="button" data-action="sign-out">Sign out</button>`
      : `${feedback}<a class="btn btn-small" href="/signin${location.pathname.length > 1 && !/^\/(signin|signup|forgot-password|reset-password)/.test(location.pathname) ? `?next=${encodeURIComponent(location.pathname)}` : ""}">Sign in</a>`;
  }

  // ── Messages: success banner on the next screen, and short pop-up notes ──────
  let flash = null;
  const setFlash = (text) => (flash = text);

  let toastTimer;
  function toast(text) {
    const el = document.getElementById("toast");
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 5000);
  }

  // ── Quick check-in: an optional survey in a drawer, opened only from the feedback icon in the top bar ──
  // It sits on top of the page, so the chat, results and any search stay exactly as they were. The draft stays
  // while the drawer is closed (and after a failed send) until it's sent. A retry reuses the draft's id, so the
  // server never saves it twice.
  const survey = { def: null, points: null, id: null, answers: {}, done: false };
  const newSurveyId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
  const POINTS_NOTE = "coHabit Points are pilot participation points. They have no cash value and can't be redeemed for anything yet.";

  async function openSurvey() {
    const dialog = document.getElementById("survey");
    if (!dialog || dialog.open) return;
    try {
      const d = await api("/api/survey");
      survey.def = d.survey;
      survey.points = d.points;
    } catch (e) {
      if (!survey.def) return toast(e.message);
    }
    if (!survey.id) {
      survey.id = newSurveyId();
      renderSurveyForm();
    }
    surveyPointsNote();
    dialog.showModal();
    dialog.querySelector(".drawer-x").focus();
  }

  function surveyPointsNote() {
    const el = document.getElementById("survey-points");
    if (!el || !survey.def) return;
    const p = survey.points || { signedIn: false };
    el.innerHTML = !p.signedIn
      ? `No account needed. Signed-in members earn ${survey.def.points} coHabit Points for their first check-in.`
      : p.earned
        ? `You've already earned your ${survey.def.points} coHabit Points for this check-in. You can still send more ideas. <span class="muted">${POINTS_NOTE}</span>`
        : `Your first check-in earns <strong>${survey.def.points} coHabit Points</strong>. <span class="muted">${POINTS_NOTE}</span>`;
  }

  function renderSurveyForm() {
    const s = survey.def;
    document.getElementById("survey-done").hidden = true;
    document.getElementById("survey-form").hidden = false;
    document.getElementById("survey-body").innerHTML = `
      <p class="survey-points small" id="survey-points"></p>
      ${s.questions
        .map((q, i) => {
          const ex = q.exclusive && q.options.find((o) => o.value === q.exclusive);
          const hint = q.multi ? `Select all that apply${ex ? `. “${esc(ex.label)}” can't be combined with others.` : "."}` : "Choose one. Tap it again to clear.";
          return `
        <fieldset class="sq" aria-describedby="sq-hint-${q.key}">
          <legend><span class="sq-n">${i + 1}.</span> ${esc(q.text)}</legend>
          <p class="small muted sq-hint" id="sq-hint-${q.key}">${hint}</p>
          <div class="sq-options">
            ${q.options.map((o) => `<button type="button" class="sq-chip" data-action="survey-pick" data-q="${q.key}" data-v="${o.value}" aria-pressed="false">${esc(o.label)}</button>`).join("")}
          </div>
          <p class="field-error" id="sq-error-${q.key}" role="alert"></p>
        </fieldset>`;
        })
        .join("")}
      <div class="sq">
        <label class="sq-label" for="survey-comment">${esc(s.commentLabel)}</label>
        <textarea id="survey-comment" rows="4" maxlength="${s.commentMax}" aria-describedby="survey-count"></textarea>
        <p class="small muted sq-count" id="survey-count">0 / ${s.commentMax}</p>
        <p class="field-error" id="sq-error-comment" role="alert"></p>
      </div>`;
    document.getElementById("survey-error").textContent = "";
    syncSurvey();
  }

  function surveyAnswers() {
    const out = {};
    for (const [k, v] of Object.entries(survey.answers)) if (v != null && !(Array.isArray(v) && !v.length)) out[k] = v;
    return out;
  }
  const surveyComment = () => (document.getElementById("survey-comment")?.value || "").trim();
  const surveyEmpty = () => !Object.keys(surveyAnswers()).length && !surveyComment();

  function surveyPick(key, value) {
    const q = survey.def.questions.find((x) => x.key === key);
    const cur = survey.answers[key];
    if (q.multi) {
      let list = Array.isArray(cur) ? [...cur] : [];
      if (list.includes(value)) list = list.filter((v) => v !== value);
      else if (value === q.exclusive) list = [value]; // "I haven't looked yet" / "None of these" clears the rest
      else list = list.filter((v) => v !== q.exclusive).concat(value);
      survey.answers[key] = list;
    } else survey.answers[key] = cur === value ? null : value;
    document.getElementById(`sq-error-${key}`).textContent = "";
    syncSurvey();
  }

  function syncSurvey() {
    for (const b of document.querySelectorAll("#survey .sq-chip")) {
      const v = survey.answers[b.dataset.q];
      b.setAttribute("aria-pressed", String(Array.isArray(v) ? v.includes(b.dataset.v) : v === b.dataset.v));
    }
    const comment = document.getElementById("survey-comment");
    if (comment) document.getElementById("survey-count").textContent = `${comment.value.length} / ${survey.def.commentMax}`;
    const empty = surveyEmpty();
    document.getElementById("survey-send").disabled = empty;
    document.getElementById("survey-hint").textContent = empty ? "Answer any question or add a comment to send, or choose Not now." : "";
  }

  async function sendSurvey() {
    if (surveyEmpty()) return syncSurvey();
    const btn = document.getElementById("survey-send");
    const errorEl = document.getElementById("survey-error");
    for (const el of document.querySelectorAll("#survey .field-error")) el.textContent = "";
    btn.disabled = true;
    btn.textContent = "Sending…";
    try {
      // demo: a label only, for anyone whose Demo mode lives in this browser (a renter's is read on the server).
      const d = await api("/api/survey", { method: "POST", body: { id: survey.id, answers: surveyAnswers(), comment: surveyComment(), page: location.pathname, demo: demoOn() } });
      if (survey.points && survey.points.signedIn) {
        survey.points.earned = survey.points.earned || d.awarded;
        survey.points.balance = d.balance;
      }
      if (me.user && d.balance != null) me.user.points = d.balance;
      showSurveyDone(d);
    } catch (e) {
      // Nothing is lost: the answers stay, and sending again reuses the same id.
      const fieldEl = e.field && document.getElementById(`sq-error-${e.field}`);
      if (fieldEl) {
        fieldEl.textContent = e.message;
        fieldEl.closest(".sq").scrollIntoView({ block: "nearest" });
      } else errorEl.textContent = e.status === 0 ? "Couldn't send your feedback. Your answers are still here, so try again." : `${e.message} Your answers are still here.`;
    } finally {
      btn.textContent = "Send feedback";
      if (!survey.done) syncSurvey();
    }
  }

  function showSurveyDone(d) {
    survey.done = true;
    document.getElementById("survey-form").hidden = true;
    const done = document.getElementById("survey-done");
    done.innerHTML = d.awarded
      ? `<p class="done-mark" aria-hidden="true">🎉</p>
         <h3 tabindex="-1">Thanks for helping shape coHabit! You earned ${d.points} coHabit Points 🎉</h3>
         <p class="small muted">Your balance: ${d.balance} points. ${POINTS_NOTE}</p>
         <div class="actions"><button class="btn" type="button" data-action="survey-close">Close</button></div>`
      : `<p class="done-mark" aria-hidden="true">✓</p>
         <h3 tabindex="-1">Thanks for helping shape coHabit!</h3>
         <div class="actions"><button class="btn" type="button" data-action="survey-close">Close</button></div>`;
    done.hidden = false;
    done.querySelector("h3").focus();
  }

  // After a successful send, the next opening starts a fresh draft.
  function surveyClosed() {
    if (!survey.done) return;
    survey.done = false;
    survey.answers = {};
    survey.id = null;
  }

  // ── Shared view pieces ───────────────────────────────────────────────────────
  const sampleFootnote = `<p class="footnote">All names, addresses, and contact details shown are fictional sample data.</p>`;
  const sampleTag = `<span class="tag">Fictional sample data</span>`;

  // An in-page "are you sure?" box. Resolves true only when the confirm button is pressed.
  function confirmDialog({ title, text, confirmLabel, cancelLabel = "Cancel", danger = false }) {
    const dialog = document.getElementById("confirm");
    if (!dialog || !dialog.showModal) return Promise.resolve(window.confirm(`${title}\n\n${text}`));
    document.getElementById("confirm-title").textContent = title;
    document.getElementById("confirm-text").textContent = text;
    dialog.querySelector('button[value="cancel"]').textContent = cancelLabel;
    const ok = document.getElementById("confirm-ok");
    ok.textContent = confirmLabel;
    ok.className = danger ? "btn btn-danger-solid" : "btn";
    // Answer on the click itself. (The dialog's own "close" event can arrive late when the page isn't being drawn.)
    return new Promise((resolve) => {
      const finish = (answer) => {
        dialog.removeEventListener("click", onClick);
        dialog.removeEventListener("cancel", onCancel);
        if (dialog.open) dialog.close();
        resolve(answer);
      };
      const onClick = (e) => {
        const button = e.target.closest("button");
        if (!button) return;
        e.preventDefault();
        finish(button.value === "ok");
      };
      const onCancel = (e) => {
        e.preventDefault(); // Escape key
        finish(false);
      };
      dialog.addEventListener("click", onClick);
      dialog.addEventListener("cancel", onCancel);
      dialog.showModal();
    });
  }

  function statusPill(status) {
    return status === "active"
      ? `<span class="pill pill-ok"><span class="dot" aria-hidden="true"></span>Active</span>`
      : `<span class="pill pill-off"><span class="dot" aria-hidden="true"></span>Inactive</span>`;
  }

  // One block for every "nothing here yet" situation: what it is, why, and what to do next.
  function emptyState(title, text, action = "") {
    return `<div class="empty"><p class="empty-title">${title}</p><p>${text}</p>${action ? `<div class="actions">${action}</div>` : ""}</div>`;
  }

  const tile = (label, value, note = "") =>
    `<div class="tile"><dt>${label}</dt><dd>${value}</dd>${note ? `<span class="tile-note">${note}</span>` : ""}</div>`;

  const sampleNotice = (extra = "") =>
    `<div class="notice notice-info" role="note"><span><strong>Sample data.</strong> Everything on this page is fictional and only shows how coHabit looks. ${extra}</span></div>`;

  function samplePill(status) {
    const kind = status === "All clear" ? "ok" : "warn";
    return `<span class="pill pill-${kind}"><span class="dot" aria-hidden="true"></span>${esc(status)}</span>`;
  }

  function messageView(title, text, actions = "", brand) {
    return {
      title,
      brand,
      html: `
      <div class="panel">
        <h1 tabindex="-1">${esc(title)}</h1>
        <p class="muted">${text}</p>
        ${actions ? `<div class="actions">${actions}</div>` : ""}
      </div>`,
    };
  }

  function signInView(next, brand) {
    return signInPage(next || "");
  }
  function errorView(e, brand) {
    if (e.status === 401) {
      me = { user: null, sessionExpired: e.code === "session_expired" };
      renderAccount();
      return signInView(location.pathname, brand);
    }
    if (e.status === 403) return messageView("Not available", esc(e.message), `<a class="btn btn-quiet" href="/">Go to home page</a>`, brand);
    if (e.status === 404) return messageView("Not found", esc(e.message), `<a class="btn btn-quiet" href="/">Go to home page</a>`, brand);
    return messageView("Something went wrong", esc(e.message), `<button class="btn btn-quiet" type="button" data-action="reload">Try again</button>`, brand);
  }

  // Signed-in + right account type, or a view explaining what to do.
  function gate(type, brand) {
    if (!me.user) return signInView(location.pathname, brand);
    if (!me.user.accountType) {
      navigate("/welcome?next=" + encodeURIComponent(location.pathname), true);
      return null;
    }
    if (type && me.user.accountType !== type) {
      const other = me.user.accountType === "landlord" ? "/landlord" : "/roommates";
      return messageView(
        type === "landlord" ? "This area is for landlords" : "This area is for renters",
        `You signed up as a ${esc(me.user.accountType)}, so this page isn't available to you.`,
        `<a class="btn" href="${other}">Go to your ${me.user.accountType === "landlord" ? "dashboard" : "matches"}</a>`,
        brand
      );
    }
    return undefined;
  }

  // ── Accounts: sign up, sign in, confirm email, reset password ───────────────
  // One account system (Better Auth) for Google and for email and password. Email and password only shows when
  // coHabit can send email; until then, everything works with Google as before.
  let cfg = { passwordSignIn: false, devInbox: false };
  const loadConfig = () =>
    api("/api/config")
      .then((c) => (cfg = { ...cfg, ...c }))
      .catch(() => cfg);
  const focusHeading = () => document.querySelector("#app h1")?.focus();

  // Which way someone came in: "renter" (find a room or roommate) or "landlord" (list your space).
  // Remembered in this browser only, to open the same sign-up form and order next time.
  const PATH_KEY = "cohabit.path";
  const rememberPath = (p) => {
    try {
      if (p === "renter" || p === "landlord") localStorage.setItem(PATH_KEY, p);
    } catch {}
  };
  const rememberedPath = () => {
    try {
      const v = localStorage.getItem(PATH_KEY);
      return v === "renter" || v === "landlord" ? v : null;
    } catch {
      return null;
    }
  };
  const homeFor = (type) => (type === "landlord" ? "/landlord" : type === "renter" ? "/assistant" : "/welcome");

  // ── Renter sign-up and setup ("Gen Z mode", same palette as the home page; styles under .ob-* in styles.css) ──
  // Where people come back to: "Keep exploring" on sign-in and sign-up, the end of renter setup and "Finish later"
  // all go back to the page the visitor came from. It's remembered in this browser for a day, so it survives the
  // Google redirect and the email confirmation link opening in another tab.
  const RETURN_KEY = "cohabit.returnTo";
  const NOT_A_RETURN = /^\/(signin|signup|forgot-password|reset-password|welcome|setup|signin-error|dev\/)/;
  const PRIVATE_PAGE = /^\/(assistant|renter|rooms|requests|saved|preferences|landlord|account|admin)(\/|$|\?|#)/;
  const safeReturn = (p) => (typeof p === "string" && /^\/(?!\/)\S*$/.test(p) && p.length <= 300 && !NOT_A_RETURN.test(p) ? p : null);
  let lastPage = null; // the last ordinary page shown in this tab (not sign-in, sign-up or setup)
  function saveReturn(p) {
    const s = safeReturn(p);
    if (!s) return;
    try {
      localStorage.setItem(RETURN_KEY, JSON.stringify({ p: s, at: Date.now() }));
    } catch {}
  }
  function storedReturn() {
    try {
      const r = JSON.parse(localStorage.getItem(RETURN_KEY) || "null");
      return r && Date.now() - r.at < 86400000 ? safeReturn(r.p) : null;
    } catch {
      return null;
    }
  }
  const clearReturn = () => {
    try {
      localStorage.removeItem(RETURN_KEY);
    } catch {}
  };
  // "Keep exploring": the last ordinary page, or the requested page if anyone may see it, or the home page.
  const explorePath = (next) => safeReturn(lastPage) || (safeReturn(next) && !PRIVATE_PAGE.test(next) ? next : null) || "/";
  // After signing in or finishing setup, a renter goes back to where they were (or to the assistant).
  const renterLanding = (next) => safeReturn(next) || storedReturn() || "/assistant";
  // The renter sign-up screen's Google button: /welcome then knows they chose the renter path there, so it doesn't ask
  // "landlord or renter?" again (password sign-up already saves it). Kept for 30 minutes, used once.
  const RENTER_INTENT = "cohabit.signupRenter";
  const markRenterIntent = () => {
    try {
      localStorage.setItem(RENTER_INTENT, String(Date.now()));
    } catch {}
  };
  function takeRenterIntent() {
    try {
      const at = Number(localStorage.getItem(RENTER_INTENT));
      localStorage.removeItem(RENTER_INTENT);
      return at > 0 && Date.now() - at < 30 * 60000;
    } catch {
      return false;
    }
  }
  // A place picked in the Listings search, carried into setup as the area (this browser only, 7 days).
  const AREA_KEY = "cohabit.searchArea";
  const AREA_SHAPE = /^[A-Za-z][A-Za-z .'-]{1,39}$/;
  function storeSearchArea(name) {
    if (!AREA_SHAPE.test(name || "")) return;
    try {
      localStorage.setItem(AREA_KEY, JSON.stringify({ name, at: Date.now() }));
    } catch {}
  }
  function storedSearchArea() {
    try {
      const r = JSON.parse(localStorage.getItem(AREA_KEY) || "null");
      return r && Date.now() - r.at < 7 * 86400000 && AREA_SHAPE.test(r.name) ? r.name : null;
    } catch {
      return null;
    }
  }

  const obArrow = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
  const obHeader = (step) => `
      <header class="ob-top">
        <a class="ob-logo" href="/" aria-label="coHabit, home">co<span class="ob-logo-h" aria-hidden="true">H</span><span class="sr-only">H</span>abit</a>
        ${step ? `<span class="ob-step">Step ${step} of 2</span>` : ""}
      </header>`;
  const obGoogle = (next, primary, action = "sign-in") =>
    `<button class="${primary ? "ob-primary ob-google-main" : "ob-google"}" type="button" data-action="${action}" data-next="${esc(next || "")}" aria-label="Continue with Google">${icon("google", 18)}<span>Continue with Google</span></button>`;
  const obEmail = () => field("email", "Email", input("email", 'type="email" autocomplete="email" inputmode="email" required maxlength="254" spellcheck="false" autocapitalize="off"', ""));
  const obMain = (label, type = "submit", extra = "") => `<button class="ob-primary" type="${type}" aria-label="${esc(label)}"${extra}><span>${label}</span><span class="ob-arrow">${obArrow}</span></button>`;
  const obTerms = `<a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>`;

  // Sign up (renters): "Make yourself at home." Only what an account needs: email and password where passwords are on,
  // or Google. The first name and the rest come in setup. Terms and privacy are agreed to here, as before.
  function renterSignUpPage() {
    const next = new URLSearchParams(location.search).get("next") || "";
    saveReturn(next || lastPage); // nothing to return to: renters land on the assistant, as before
    const explore = explorePath(next);
    const signinHref = `/signin${next ? `?next=${encodeURIComponent(next)}` : ""}`;
    return {
      title: "Create an account",
      page: "auth",
      html: `
      <div class="ob-page">
        ${obHeader()}
        <section class="ob-card" aria-labelledby="ob-title">
          <h1 class="ob-title" id="ob-title" tabindex="-1">Make yourself <em>at home.</em></h1>
          <p class="ob-sub">Join for picks that feel more you.</p>
          ${
            cfg.passwordSignIn
              ? `<form class="ob-form" id="signup-form" data-as="renter" novalidate>
            ${obEmail()}
            ${passwordField("password", "Password", "new-password", "At least 8 characters.")}
            <p class="form-error" id="form-error" role="alert"></p>
            ${obMain("Create account")}
            <p class="ob-fine">We'll email you a link to confirm your address. By creating an account you agree to the ${obTerms}.</p>
          </form>
          <p class="ob-or"><span>or</span></p>
          ${obGoogle(next, false, "signup-google")}`
              : `${obGoogle(next, true, "signup-google")}
          <p class="ob-fine">We only get your name and email address from Google. By continuing you agree to the ${obTerms}.</p>`
          }
          <div class="ob-links">
            <p>Have an account? <a href="${signinHref}">Sign in</a></p>
            <button class="ob-link" type="button" data-action="keep-exploring" data-to="${esc(explore)}">Keep exploring</button>
          </div>
          <p class="ob-aside">Listing a place? <a href="/signup?as=landlord">Landlord sign-up</a></p>
        </section>
      </div>`,
    };
  }

  function obCheckEmailHtml(email) {
    return `
        <section class="ob-card" aria-labelledby="ob-title" role="status">
          <h1 class="ob-title" id="ob-title" tabindex="-1">Check your <em>email.</em></h1>
          <p class="ob-sub">We sent a link to <strong>${esc(email)}</strong>. Open it to finish creating your account. It expires in 24 hours.</p>
          <p class="ob-fine">Nothing there after a few minutes? Check your spam folder.${cfg.devInbox ? ` Local preview: emails go to the <a href="/dev/inbox">local test inbox</a> instead of being sent.` : ""}</p>
          <button class="ob-google" type="button" data-action="resend-confirm" data-email="${esc(email)}"><span>Send the link again</span></button>
          <div class="ob-links">
            <p>Confirmed it? <a href="/signin">Sign in</a></p>
            <button class="ob-link" type="button" data-action="keep-exploring" data-to="${esc(explorePath(""))}">Keep exploring</button>
          </div>
        </section>`;
  }

  // ── Renter setup: "Your next chapter?" then "What's your home energy?" ────────
  // Saved to the renter's account (first name) and to the answers the assistant and its matching use; anything left
  // blank stays unset. Each screen has one main button, plus Back and Finish later; both can be reopened any time.
  const LOOKING = [["room", "A room"], ["roommates", "A roommate"], ["both", "Both"]];
  const ENERGY = [
    ["noise", "Your ideal weeknight?", [["quiet", "Quiet recharge"], ["moderate", "A little company"], ["lively", "Something social"]]],
    ["cleanliness", "Your tidy level?", [["tidy", "Tidy daily"], ["average", "Some clutter is fine"], ["relaxed", "Flexible, but hygienic"]]],
    ["guests", "Friends visiting?", [["rarely", "Rarely"], ["sometimes", "Sometimes"], ["often", "Often"]]],
  ];
  const obChips = (group, options, value, labelledBy) =>
    `<div class="ob-chips" role="group" aria-labelledby="${labelledBy}" id="f-${group}" tabindex="-1">${options
      .map(([v, l]) => `<button type="button" class="ob-chip" data-action="ob-pick" data-group="${group}" data-v="${v}" aria-pressed="${v === value}">${esc(l)}</button>`)
      .join("")}</div>`;
  const monthLabel = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  function upcomingMonths(n) {
    const now = new Date();
    return Array.from({ length: n }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const v = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      return [v, monthLabel(v)];
    });
  }
  const setupActions = (mainLabel, backTo) => `
            <p class="form-error" id="form-error" role="alert"></p>
            ${obMain(mainLabel)}
            <div class="ob-links">
              <button class="ob-link" type="button" data-action="ob-back" data-to="${esc(backTo)}">Back</button>
              <button class="ob-link" type="button" data-action="ob-later">Finish later</button>
            </div>`;

  async function setupBasicsPage() {
    const blocked = gate("renter");
    if (blocked !== undefined) return blocked;
    const d = await api("/api/assistant/setup");
    const a = d.answers || {};
    const first = (d.name || "").trim().split(/\s+/)[0] || "";
    const carried = !a.areas ? storedSearchArea() : null;
    const area = (a.areas && a.areas[0]) || carried || "";
    const months = upcomingMonths(18);
    const monthValue = a.move_in_month || "";
    const monthOptions = [["", "Not sure yet"], ...months, ...(monthValue && !months.some(([v]) => v === monthValue) ? [[monthValue, monthLabel(monthValue)]] : [])];
    return {
      title: "Your next chapter",
      page: "setup",
      html: `
      <div class="ob-page">
        ${obHeader(1)}
        <section class="ob-card ob-card-wide" aria-labelledby="ob-title">
          <h1 class="ob-title" id="ob-title" tabindex="-1">Your next <em>chapter?</em></h1>
          <p class="ob-sub">A few basics so your picks fit. Not sure about one? Leave it blank.</p>
          <form class="ob-form" id="ob-basics-form" novalidate>
            ${field("name", "First name", input("name", 'type="text" autocomplete="given-name" maxlength="50"', first))}
            <div class="field" data-field="looking_for">
              <p class="ob-label" id="l-looking_for">Looking for</p>
              ${obChips("looking_for", LOOKING, a.looking_for || "", "l-looking_for")}
              <p class="field-error" id="e-looking_for"></p>
            </div>
            <div class="ob-row">
              ${field("budget_max", "Monthly budget", `<div class="ob-money"><span aria-hidden="true">$</span>${input("budget_max", 'type="text" inputmode="numeric" autocomplete="off" maxlength="6" placeholder="1200"', a.budget_max ?? "")}</div>`, "Your share, per month.")}
              ${field("move_in_month", "Move-in", select("move_in_month", monthOptions, monthValue))}
            </div>
            <div class="field ob-area" data-field="areas">
              <p class="ob-label">Area</p>
              ${area ? `<p class="ob-area-now" id="ob-area-now"><strong>${esc(area)}</strong>${carried ? `<span class="ob-muted">from your search</span>` : ""}<button class="ob-link" type="button" data-action="ob-change-area">Change</button></p>` : ""}
              <div class="ob-area-pick"${area ? " hidden" : ""}>${placeField({ id: "f-areas", label: '<span class="sr-only">Area</span>', placeholder: "Town or neighborhood, like Waltham", value: area })}</div>
              <p class="field-error" id="e-areas"></p>
            </div>
            ${setupActions("Next", storedReturn() || explorePath(""))}
          </form>
        </section>
      </div>`,
      mount: () => {
        const box = document.getElementById("f-areas");
        if (box)
          attachPlaceField(box, {
            types: PLACE_TYPES,
            onPick: (place) => {
              const name = place.label.split(",")[0].trim();
              box.value = AREA_SHAPE.test(name) ? name : place.town || name;
            },
            onUnavailable: () => {},
          });
      },
    };
  }

  async function setupLifestylePage() {
    const blocked = gate("renter");
    if (blocked !== undefined) return blocked;
    const a = (await api("/api/assistant/setup")).answers || {};
    return {
      title: "Your home energy",
      page: "setup",
      html: `
      <div class="ob-page">
        ${obHeader(2)}
        <section class="ob-card ob-card-wide" aria-labelledby="ob-title">
          <h1 class="ob-title" id="ob-title" tabindex="-1">What's your <em>home energy?</em></h1>
          <p class="ob-sub">Tap what fits. Tap again to clear it.</p>
          <form class="ob-form" id="ob-life-form" novalidate>
            ${ENERGY.map(
              ([f, q, opts]) => `
            <div class="field ob-q" data-field="${f}">
              <p class="ob-label" id="l-${f}">${q}</p>
              ${obChips(f, opts, a[f] || "", `l-${f}`)}
              <p class="field-error" id="e-${f}"></p>
            </div>`
            ).join("")}
            ${setupActions("Finish", "/setup/basics")}
          </form>
        </section>
      </div>`,
    };
  }

  const pickedChip = (form, group) => form.querySelector(`[data-group="${group}"][aria-pressed="true"]`)?.dataset.v || null;
  function pickObChip(button) {
    const pressed = button.getAttribute("aria-pressed") === "true";
    button
      .closest(".ob-chips")
      .querySelectorAll(".ob-chip")
      .forEach((b) => b.setAttribute("aria-pressed", String(b === button && !pressed)));
  }
  function changeObArea() {
    document.getElementById("ob-area-now")?.remove();
    const pick = document.querySelector(".ob-area-pick");
    const box = document.getElementById("f-areas");
    if (!pick || !box) return;
    pick.hidden = false;
    box.value = "";
    box.focus();
  }
  // The Basics answers, checked here first. With lenient (Finish later), anything that doesn't pass is left out.
  function basicsBody(form, lenient) {
    const errors = [];
    const name = form.elements.name.value.trim();
    const budget = form.elements.budget_max.value.replace(/[$,\s]/g, "");
    const area = (document.getElementById("f-areas")?.value || "").split(",")[0].trim();
    const body = { answers: { looking_for: pickedChip(form, "looking_for"), move_in_month: form.elements.move_in_month.value || null } };
    if (name) {
      if (/^[\p{L}\p{M}][\p{L}\p{M}' .-]{0,49}$/u.test(name)) body.name = name;
      else errors.push({ field: "name", message: "Use letters only. Spaces, hyphens and apostrophes are fine." });
    } else if (!lenient) errors.push({ field: "name", message: "Enter your first name." });
    if (!budget) body.answers.budget_max = null;
    else if (/^\d{1,5}$/.test(budget) && Number(budget) >= 1 && Number(budget) <= 50000) body.answers.budget_max = Number(budget);
    else errors.push({ field: "budget_max", message: "Enter a whole number of dollars, like 1200." });
    if (!area) body.answers.areas = null;
    else if (AREA_SHAPE.test(area)) body.answers.areas = [area];
    else errors.push({ field: "areas", message: "Use a town or neighborhood name, like Waltham." });
    return { body, errors };
  }
  const lifeBody = (form) => ({ answers: Object.fromEntries(ENERGY.map(([f]) => [f, pickedChip(form, f)])) });

  async function submitBasics(form) {
    const { body, errors } = basicsBody(form, false);
    if (errors.length) return showErrors(form, errors[0]);
    const btn = form.querySelector("[type=submit]");
    btn.disabled = true;
    try {
      await api("/api/assistant/setup", { method: "POST", body });
    } catch (e) {
      btn.disabled = false;
      return showErrors(form, e.field && form.querySelector(`#e-${e.field}`) ? e : { message: e.message });
    }
    if (body.name) await loadMe();
    navigate("/setup/lifestyle");
  }

  async function submitLifestyle(form) {
    const btn = form.querySelector("[type=submit]");
    btn.disabled = true;
    try {
      await api("/api/assistant/setup", { method: "POST", body: { ...lifeBody(form), status: "done" } });
    } catch (e) {
      btn.disabled = false;
      return showErrors(form, e.field && form.querySelector(`#e-${e.field}`) ? e : { message: e.message });
    }
    await loadMe();
    leaveSetup("You're all set. Your picks just got more you. Change your answers anytime from your account.");
  }

  // Finish later: what's on this screen and passes the checks is saved, then back to where they were.
  async function finishLater(button) {
    const form = button.closest("form");
    const body = form.id === "ob-basics-form" ? basicsBody(form, true).body : lifeBody(form);
    button.disabled = true;
    try {
      await api("/api/assistant/setup", { method: "POST", body: { ...body, status: "later" } });
    } catch {
      // A value the server refuses doesn't keep anyone here: the earlier answers stay, and setup is put off.
      try {
        await api("/api/assistant/setup", { method: "POST", body: { status: "later" } });
      } catch {}
    }
    await loadMe();
    leaveSetup("Saved for later. Pick up anytime from your account.");
  }

  async function obBack(button) {
    const form = button.closest("form");
    // Going back from the second screen keeps what was tapped there.
    if (form && form.id === "ob-life-form") {
      try {
        await api("/api/assistant/setup", { method: "POST", body: lifeBody(form) });
      } catch {}
    }
    navigate(button.dataset.to || "/");
  }

  function leaveSetup(message) {
    const to = storedReturn() || "/assistant";
    clearReturn();
    setFlash(message);
    navigate(to, true);
  }


  const passwordField = (id, label, autocomplete, hint = "", after = "") =>
    field(
      id,
      label,
      `<div class="pw-wrap"><input id="f-${id}" name="${id}" type="password" autocomplete="${autocomplete}" required minlength="8" maxlength="128" aria-describedby="h-${id} e-${id}" /><button class="pw-toggle" type="button" data-action="pw-toggle" data-for="f-${id}" aria-controls="f-${id}" aria-pressed="false">Show</button></div>${after}`,
      hint
    );
  const googleButton = (next, label = "Continue with Google", primary = false) => `<button class="btn${primary ? "" : " btn-quiet"} btn-google" type="button" data-action="sign-in" data-next="${esc(next || "")}">${icon("google", 18)} ${label}</button>`;
  const orLine = `<p class="or-line"><span>or</span></p>`;
  const devInboxLink = (cfg) => (cfg.devInbox ? `<p class="hint">Local preview: emails go to the <a href="/dev/inbox">local test inbox</a> instead of being sent.</p>` : "");

  function checkEmailHtml(email, kind, cfg) {
    const what =
      kind === "reset"
        ? `If there's a coHabit account for <strong>${esc(email)}</strong>, we've sent a link to reset its password. It works once and expires in 1 hour.`
        : `We sent a link to <strong>${esc(email)}</strong>. Open it to finish creating your account; it expires in 24 hours.`;
    return `
      <div class="auth-card" role="status">
        <h1 tabindex="-1">Check your email</h1>
        <p>${what}</p>
        <p class="hint">Nothing there after a few minutes? Check your spam folder.</p>
        ${devInboxLink(cfg)}
        <div class="actions">
          ${kind === "reset" ? `<a class="btn" href="/signin">Back to sign in</a>` : `<button class="btn btn-quiet" type="button" data-action="resend-confirm" data-email="${esc(email)}">Send the link again</button><a class="btn" href="/signin">Sign in</a>`}
        </div>
      </div>`;
  }

  // Sign in: "Hey, you. Welcome back." Email and password with "Forgot password?" where passwords are on, and Google;
  // "Create account" and "Keep exploring". For renters and landlords, and wherever a page needs signing in.
  function signInPage(nextParam) {
    const next = nextParam ?? new URLSearchParams(location.search).get("next") ?? "";
    if (me.user) {
      navigate(homeFor(me.user.accountType) === "/welcome" ? "/welcome" + (next ? "?next=" + encodeURIComponent(next) : "") : next.startsWith(homeFor(me.user.accountType)) ? next : homeFor(me.user.accountType), true);
      return null;
    }
    const expired = me.sessionExpired;
    saveReturn(next || lastPage); // nothing to return to: renters land on the assistant, as before
    const explore = explorePath(next);
    const signupHref = `/signup?as=renter${next ? `&next=${encodeURIComponent(next)}` : ""}`;
    return {
      title: expired ? "Your session has ended" : "Sign in",
      page: "auth",
      html: `
      <div class="ob-page">
        ${obHeader()}
        <section class="ob-card" aria-labelledby="ob-title">
          <h1 class="ob-title" id="ob-title" tabindex="-1">Hey, you. <em>Welcome back.</em></h1>
          <p class="ob-sub">${expired ? "Your session ended. Sign in to pick up where you left off." : "Sign in for your picks and saved progress."}</p>
          ${
            cfg.passwordSignIn
              ? `<form class="ob-form" id="signin-form" data-next="${esc(next)}" novalidate>
            ${obEmail()}
            ${passwordField("password", "Password", "current-password", "", `<a class="ob-forgot" href="/forgot-password">Forgot password?</a>`)}
            <p class="form-error" id="form-error" role="alert"></p>
            ${obMain("Sign in")}
          </form>
          <p class="ob-or"><span>or</span></p>
          ${obGoogle(next, false)}`
              : `${obGoogle(next, true)}
          <p class="ob-fine">coHabit uses your Google account. We only get your name and email address.</p>`
          }
          <div class="ob-links">
            <p>New here? <a href="${signupHref}">Create account</a></p>
            <button class="ob-link" type="button" data-action="keep-exploring" data-to="${esc(explore)}">Keep exploring</button>
          </div>
        </section>
      </div>`,
    };
  }

  async function submitSignIn(form) {
    const btn = form.querySelector("[type=submit]");
    const body = { email: form.elements.email.value.trim(), password: form.elements.password.value };
    btn.disabled = true;
    try {
      await api("/api/auth/sign-in/email", { method: "POST", body });
    } catch (e) {
      btn.disabled = false;
            if (e.code === "EMAIL_NOT_VERIFIED") {
        showErrors(form, { message: "Confirm your email first. We've sent you a new link." });
        if (cfg.devInbox) form.querySelector("#form-error").insertAdjacentHTML("beforeend", ` <a href="/dev/inbox">Open the local test inbox</a>.`);
        return;
      }
      if (e.code === "INVALID_EMAIL_OR_PASSWORD") return showErrors(form, { message: "That email and password don't match. Try again, or reset your password." });
      return showErrors(form, e);
    }
    form.elements.password.value = "";
    await loadMe();
    renderAccount();
    const next = form.dataset.next || "";
    // Renters: setup once if they're new, otherwise back to where they were.
    if (me.user && me.user.accountType === "renter") {
      if (me.setupPending) return navigate("/setup/basics", true);
      const to = renterLanding(next);
      clearReturn();
      return navigate(to, true);
    }
    // Returning users go straight to their side; anyone without one answers the one-time question.
    const home = homeFor(me.user && me.user.accountType);
    navigate(home === "/welcome" ? "/welcome" + (next ? "?next=" + encodeURIComponent(next) : "") : next && next.startsWith(home) ? next : home, true);
  }

  // Sign up: renter ("Find a room or roommate") or landlord ("List your space"); one form, two paths.
  function signUpPage() {
    if (me.user) {
      navigate(homeFor(me.user.accountType), true);
      return null;
    }
    const want = new URLSearchParams(location.search).get("as");
    const as = want === "landlord" || want === "renter" ? want : rememberedPath() || "renter";
    rememberPath(as);
    // Renters: "Make yourself at home." Landlords keep the original form below, unchanged.
    if (as === "renter") return renterSignUpPage();
        const renter = as === "renter";
    const next = renter ? "/assistant" : "/landlord";
    const tabs = `
        <div class="seg auth-path" role="group" aria-label="I want to">
          <button type="button" data-action="signup-as" data-as="renter" aria-pressed="${renter}">Find a room or roommate</button>
          <button type="button" data-action="signup-as" data-as="landlord" aria-pressed="${!renter}">List your space</button>
        </div>`;
    if (!cfg.passwordSignIn)
      return {
        title: "Create an account",
        html: `
      <div class="auth-card">
        ${tabs}
        <h1 tabindex="-1">${renter ? "Find a room or roommate" : "List your space"}</h1>
        <p class="muted">${renter ? "Create your account with Google, then tell the assistant what you're looking for." : "Create your landlord account with Google, then add your rooms or units."} We only get your name and email address.</p>
        ${googleButton(next, "Sign up with Google", true)}
        <p class="auth-switch-line">Already have an account? <a href="/signin">Sign in</a></p>
      </div>`,
      };
    const occupation = `
          <fieldset class="field auth-chips" aria-describedby="h-occupation e-occupation">
            <legend>I'm… <span class="muted">(optional)</span></legend>
            <div class="sq-options">
              ${[["student", "Student"], ["working", "Working"], ["other", "Other"]].map(([v, l]) => `<button type="button" class="sq-chip" data-action="occupation-pick" data-v="${v}" aria-pressed="false">${l}</button>`).join("")}
            </div>
            <p class="hint" id="h-occupation">Pick any that fit. Student and Working can go together.</p>
            <p class="field-error" id="e-occupation"></p>
          </fieldset>`;
    return {
      title: "Create an account",
      html: `
      <div class="auth-card">
        ${tabs}
        <h1 tabindex="-1">${renter ? "Create your account" : "List your space"}</h1>
        <p class="muted">${renter ? "Find rooms and roommates that fit, with a guided chat." : "Create a landlord account to list rooms or units and hear from interested renters."}</p>
        <form class="auth-form" id="signup-form" data-as="${as}" novalidate>
          ${renter ? field("name", "First name", input("name", 'type="text" autocomplete="given-name" required maxlength="50"', "")) : field("name", "Name", input("name", 'type="text" autocomplete="name" required maxlength="80"', ""))}
          ${field("email", "Email", input("email", 'type="email" autocomplete="email" inputmode="email" required maxlength="254" spellcheck="false" autocapitalize="off"', ""))}
          ${passwordField("password", "Password", "new-password", "At least 8 characters. A short phrase is easy to remember.")}
          ${renter ? occupation : field("company", 'Company <span class="muted">(optional)</span>', input("company", 'type="text" autocomplete="organization" maxlength="100"', ""))}
          <p class="form-error" id="form-error" role="alert"></p>
          <button class="btn btn-block" type="submit">Create account</button>
          <p class="hint">We'll email you a link to confirm your address. By creating an account you agree to the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.</p>
        </form>
        ${orLine}
        ${googleButton(next, "Sign up with Google")}
        <p class="auth-switch-line">Already have an account? <a href="/signin">Sign in</a></p>
      </div>`,
    };
  }

  function pickOccupation(button) {
    const form = button.closest("form");
    const v = button.dataset.v;
    const pressed = button.getAttribute("aria-pressed") === "true";
    for (const b of form.querySelectorAll("[data-action=occupation-pick]")) {
      if (b === button) b.setAttribute("aria-pressed", String(!pressed));
      // "Other" stands alone; Student and Working can be picked together.
      else if (!pressed && (v === "other" || b.dataset.v === "other")) b.setAttribute("aria-pressed", "false");
    }
  }

  async function submitSignUp(form) {
    const btn = form.querySelector("[type=submit]");
    const as = form.dataset.as;
    // The renter screen asks only for an email and a password (the first name comes in setup).
    const body = { signupAs: as, name: form.elements.name ? form.elements.name.value.trim() : undefined, email: form.elements.email.value.trim(), password: form.elements.password.value };
    if (as === "renter") {
      const picked = [...form.querySelectorAll("[data-action=occupation-pick][aria-pressed=true]")].map((b) => b.dataset.v);
      if (picked.length) body.occupation = picked;
    } else if (form.elements.company.value.trim()) body.company = form.elements.company.value.trim();
    btn.disabled = true;
    try {
      const d = await api("/api/auth/sign-up/email", { method: "POST", body });
      rememberPath(as);
      const card = form.closest(".ob-card") || form.closest(".auth-card");
      card.outerHTML = card.classList.contains("ob-card") ? obCheckEmailHtml(d.email) : checkEmailHtml(d.email, "confirm", cfg);
      focusHeading();
    } catch (e) {
      btn.disabled = false;
      if (e.code === "PASSWORD_TOO_SHORT" || e.code === "PASSWORD_TOO_LONG") return showErrors(form, { field: "password", message: e.code === "PASSWORD_TOO_SHORT" ? "Use at least 8 characters." : "Use at most 128 characters." });
      if (e.code === "INVALID_EMAIL") return showErrors(form, { field: "email", message: "Enter a valid email address, like name@example.com." });
      showErrors(form, e.field === "signupAs" ? { message: e.message } : e);
    }
  }

  async function resendConfirm(button) {
    button.disabled = true;
    try {
      await api("/api/auth/send-verification-email", { method: "POST", body: { email: button.dataset.email } });
      toast("If that account still needs confirming, a new link is on its way.");
    } catch (e) {
      toast(e.message);
    } finally {
      setTimeout(() => (button.disabled = false), 30000);
    }
  }

  function forgotPasswordPage() {
        // Only Google sign-in where passwords are off: no password controls that couldn't work.
    if (!cfg.passwordSignIn) {
      navigate("/signin", true);
      return null;
    }
    return {
      title: "Reset your password",
      html: `
      <div class="auth-card">
        <h1 tabindex="-1">Reset your password</h1>
        <p class="muted">Enter the email you signed up with. We'll send a link to choose a new password.</p>
        <form class="auth-form" id="forgot-form" novalidate>
          ${field("email", "Email", input("email", 'type="email" autocomplete="email" inputmode="email" required maxlength="254" spellcheck="false" autocapitalize="off"', ""))}
          <p class="form-error" id="form-error" role="alert"></p>
          <button class="btn btn-block" type="submit">Send reset link</button>
        </form>
        <p class="auth-switch-line"><a href="/signin">Back to sign in</a></p>
      </div>`,
    };
  }

  async function submitForgot(form) {
    const btn = form.querySelector("[type=submit]");
    btn.disabled = true;
    try {
      const d = await api("/api/auth/request-password-reset", { method: "POST", body: { email: form.elements.email.value.trim() } });
      form.closest(".auth-card").outerHTML = checkEmailHtml(d.email, "reset", cfg);
      focusHeading();
    } catch (e) {
      btn.disabled = false;
      showErrors(form, e);
    }
  }

  // The link in the email opens this page with a one-time token. It's taken out of the address bar right away.
  let resetToken = null;
  function resetPasswordPage() {
    if (!cfg.passwordSignIn) {
      navigate("/signin", true);
      return null;
    }
    const params = new URLSearchParams(location.search);
    if (params.get("token")) {
      resetToken = params.get("token");
      history.replaceState(null, "", "/reset-password");
    }
    if (params.get("error") || !resetToken)
      return messageView("This link has expired", "Reset links work once and only for 1 hour. Ask for a new one and use the newest email.", `<a class="btn" href="/forgot-password">Get a new link</a><a class="btn btn-quiet" href="/signin">Sign in</a>`);
    return {
      title: "Choose a new password",
      html: `
      <div class="auth-card">
        <h1 tabindex="-1">Choose a new password</h1>
        <form class="auth-form" id="reset-form" novalidate>
          ${passwordField("newPassword", "New password", "new-password", "At least 8 characters.")}
          <p class="form-error" id="form-error" role="alert"></p>
          <button class="btn btn-block" type="submit">Save new password</button>
        </form>
      </div>`,
    };
  }

  async function submitReset(form) {
    const btn = form.querySelector("[type=submit]");
    btn.disabled = true;
    try {
      await api("/api/auth/reset-password", { method: "POST", body: { token: resetToken, newPassword: form.elements.newPassword.value } });
      resetToken = null;
      me = { user: null, sessionExpired: false };
      renderAccount();
      form.closest(".auth-card").outerHTML = `
      <div class="auth-card" role="status">
        <h1 tabindex="-1">Password changed</h1>
        <p>You can sign in with your new password now. For your safety, you've been signed out everywhere else.</p>
        <div class="actions"><a class="btn" href="/signin">Sign in</a></div>
      </div>`;
      focusHeading();
    } catch (e) {
      btn.disabled = false;
      if (e.code === "INVALID_TOKEN" || e.field === "token") return showErrors(form, { message: "This reset link has expired or was already used. Ask for a new one from “Forgot password?”." });
      if (e.code === "PASSWORD_TOO_SHORT") return showErrors(form, { field: "newPassword", message: "Use at least 8 characters." });
      showErrors(form, e);
    }
  }

  // Local development only: the emails coHabit would have sent, with their links.
  async function devInboxPage() {
        if (!cfg.devInbox) return notFound();
    const { messages } = await api("/api/dev/outbox");
    const linkify = (t) => esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>');
    return {
      title: "Local test inbox",
      html: `
      <div class="heading"><h1 tabindex="-1">Local test inbox</h1><p class="muted">Only on this computer. coHabit can't send email yet, so in local development each account email lands here instead.</p></div>
      ${
        messages.length
          ? `<ul class="dev-inbox" role="list">${messages
              .map((m) => `<li><p class="small muted">To ${esc(m.to)} · ${esc(new Date(m.createdAt).toLocaleString())}</p><h2 class="card-title">${esc(m.subject)}</h2><pre>${linkify(m.body)}</pre></li>`)
              .join("")}</ul>`
          : emptyState("No emails yet", "Sign up or ask for a password reset, and the email appears here.")
      }`,
    };
  }

  function togglePassword(button) {
    const inputEl = document.getElementById(button.dataset.for);
    const show = inputEl.type === "password";
    inputEl.type = show ? "text" : "password";
    button.setAttribute("aria-pressed", String(show));
    button.textContent = show ? "Hide" : "Show";
    inputEl.focus();
  }

  // The home page's photo: free under the Unsplash License, loaded from Unsplash's image servers (like demo photos).
  const HOME_PHOTO = {
    src: "https://images.unsplash.com/photo-1714978444599-83c666dbd7b7",
    page: "https://unsplash.com/photos/a-group-of-people-sitting-around-a-table-eating-pizza-o_uWKLAoYsk",
    by: "Vitaly Gariev",
    profile: "https://unsplash.com/@silverkblack",
    alt: "Housemates sharing pizza and chatting around the coffee table in their living room",
  };
  const homePhotoUrl = (w) => `${HOME_PHOTO.src}?auto=format&fit=crop&w=${w}&q=70`;

  // "List your place" on the home page goes into the existing landlord flow: visitors sign up as a landlord (the
  // choice is remembered), landlords add a unit, and signed-in people without an account type choose one first.
  // Renters don't see it (their account can't list).
  function homeListPlace() {
    const u = me.user;
    const role = u && u.accountType;
    if (role === "renter") return null;
    if (role === "landlord") return { href: "/landlord/units/new" };
    if (u) return { href: "/welcome" };
    return { href: "/signup?as=landlord", path: "landlord" };
  }

  // The home page's own header and menu (the shared top bar is hidden there). Same destinations as everywhere else.
  function homeNavItems() {
    const u = me.user;
    const role = u && u.accountType;
    const items = [];
    if (role === "renter") items.push(["/assistant", "Assistant"], ["/renter", "Matches"], ["/renter#requests-heading", "Messages"], ["/account", "Profile"]);
    else if (role === "landlord") items.push(["/landlord", "Dashboard"], ["/landlord", "Requests"], ["/account", "Profile"]);
    else if (u) items.push(["/welcome", "Get started"], ["/account", "Profile"]);
    if (u && u.isAdmin) items.push(["/admin", "Admin"]);
    return items;
  }
  function homeHeader() {
    const u = me.user;
    const items = homeNavItems();
    const links = items.map(([href, label]) => `<a class="h-link" href="${href}">${label}</a>`).join("");
    const list = homeListPlace();
    const listLink = (cls) => (list ? `<a class="${cls}" href="${list.href}"${list.path ? ` data-path="${list.path}"` : ""}>List your place</a>` : "");
    const feedback = `<button class="h-icon-btn" type="button" data-action="survey-open" aria-haspopup="dialog" aria-label="Quick check-in: share feedback" title="Quick check-in"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><use href="#i-feedback" /></svg></button>`;
    const account = u
      ? `<a class="h-who" href="/account" title="Your account: ${esc(u.email)}"><span class="h-avatar" aria-hidden="true">${esc(initials(u.name || u.email))}</span><span class="sr-only">Your profile</span></a><button class="h-out" type="button" data-action="sign-out">Sign out</button>`
      : `<a class="h-in" href="/signin">Sign in</a>`;
    return `
      <header class="h-top">
        <a class="h-logo" href="/" aria-label="coHabit, home">co<span class="h-logo-h" aria-hidden="true">H</span><span class="sr-only">H</span>abit</a>
        ${items.length ? `<nav class="h-nav" aria-label="Main">${links}</nav>` : ""}
        <div class="h-actions">${feedback}${listLink("h-list")}${account}</div>
        ${listLink("h-list h-list-phone")}
        <button class="h-menu-btn" type="button" data-action="home-menu" aria-expanded="false" aria-controls="h-menu" aria-label="Menu">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 9h14M5 15h14"/></svg>
        </button>
      </header>
      <div class="h-menu" id="h-menu" hidden>
        ${items.length ? `<nav aria-label="Menu">${links}</nav>` : ""}
        <div class="h-menu-foot${items.length ? "" : " is-only"}">
          ${listLink("h-menu-item")}
          <button class="h-menu-item" type="button" data-action="survey-open" aria-haspopup="dialog">Quick check-in</button>
          ${u ? `<button class="h-menu-item h-menu-out" type="button" data-action="sign-out">Sign out</button>` : `<a class="h-menu-item" href="/signin">Sign in</a>`}
        </div>
      </div>`;
  }

  // ── Public pages ─────────────────────────────────────────────────────────────
  // Home: "Gen Z mode" from the Figma home screen. Styles live under .h-page in styles.css, so no other page changes.
  function home() {
    const u = me.user;
    const role = u && u.accountType;
    const first = u ? esc((u.name || "").split(" ")[0] || "there") : "";
    // Two sections on one scrolling page: .h-first (header, hero, photo, purple strip; about one laptop screen) and
    // .h-section (How it works, then the footer).
    // The main button goes where each person finds their match ("List your place" in the header covers listing).
    const cta =
      role === "renter"
        ? { href: "/renter", label: "Find my match" }
        : role === "landlord"
          ? { href: "/landlord", label: "Open my dashboard" }
          : u
            ? { href: "/welcome", label: "Get started" }
            : { href: "/signup?as=renter", label: "Find my match", path: "renter" };
    const arrow = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`;
    const step = (n, title, text) => `<li class="h-step"><span class="h-step-num" aria-hidden="true">${n}</span><h3>${title}</h3><p>${text}</p></li>`;
    const words = ["Rooms", "Roommates", "Your vibe", "Your people", "Your place", "Massachusetts"];
    const band = words.map((w) => `<span>${w}</span><span class="h-star">✦</span>`).join("");
    return {
      title: "Welcome",
      page: "home",
      html: `
      <div class="h-page">
        <div class="h-first">
        ${homeHeader()}
        <section class="h-hero" aria-labelledby="h-title">
          <div class="h-hero-text">
            <p class="h-eyebrow"><span class="h-num" aria-hidden="true">01</span>${u ? `Welcome back, ${first}` : "Find your kind of home."}</p>
            <h1 class="h-title" id="h-title" tabindex="-1"><span class="h-line">Your people.</span> <span class="h-line">Your <em>place.</em></span></h1>
            <p class="h-lead">Find rooms and roommates who match how you actually want to live.</p>
          </div>
          <figure class="h-photo">
            <div class="h-photo-frame">
              <img src="${homePhotoUrl(900)}" srcset="${homePhotoUrl(600)} 600w, ${homePhotoUrl(900)} 900w, ${homePhotoUrl(1300)} 1300w" sizes="(max-width: 900px) 92vw, 50vw" alt="${esc(HOME_PHOTO.alt)}" width="900" height="675" decoding="async" fetchpriority="high" data-home-photo="1" />
            </div>
            <span class="h-sticker-good" aria-hidden="true"><strong>Good</strong><small>vibes only</small></span>
            <span class="h-sticker-pill" aria-hidden="true">Roomies, but make it right →</span>
            <figcaption class="h-credit">Photo: <a href="${HOME_PHOTO.profile}" target="_blank" rel="noopener noreferrer">${HOME_PHOTO.by}</a> on <a href="${HOME_PHOTO.page}" target="_blank" rel="noopener noreferrer">Unsplash</a></figcaption>
          </figure>
          <div class="h-cta-row">
            <a class="h-cta" href="${cta.href}"${cta.path ? ` data-path="${cta.path}"` : ""}><span>${cta.label}</span><span class="h-cta-arrow">${arrow}</span></a>
          </div>
        </section>
        <div class="h-band" aria-hidden="true"><div class="h-band-track">${band}${band}</div></div>
        </div>
        <section class="h-section" aria-labelledby="h-how">
          <p class="h-eyebrow"><span class="h-num" aria-hidden="true">02</span>How it works</p>
          <h2 class="h-h2" id="h-how">Less scrolling. <em>Better fits.</em></h2>
          <ol class="h-steps">
            ${step("1", "Drop your preferences", "Tell us your budget, move-in date, and what home feels like to you.")}
            ${step("2", "Meet your possible matches", "Explore rooms and roommates that fit, with clear reasons why.")}
            ${step("3", "Make your move", "Say hello or reach out about a room when you're ready.")}
          </ol>
        </section>
      </div>`,
    };
  }

  // Keep these two pages in step with ACCOUNTS_SETUP.md ("What is stored where").
  function privacy() {
    return {
      title: "Privacy",
      brand: "",
      html: `
      <article class="prose">
        <h1 tabindex="-1">Privacy policy</h1>
        <p class="muted">Last updated November 13, 2026. coHabit is a student project for shared student housing.</p>

        <h2>What we collect</h2>
        <ul>
          <li><strong>From Google when you sign in:</strong> your name, your email address, and Google's ID for your account. We ask Google only for basic sign-in information (openid, email, profile). We do not keep Google access tokens or your profile photo, and we never see your Google password.</li>
          <li><strong>If you sign up with email and a password:</strong> your name and email, your password as a salted hash (never the password itself), whether you've confirmed your email, and short-lived links for confirming your email or resetting your password. Optionally, renters can say whether they're a student, working or other, and landlords their company.</li>
          <li><strong>Your account type:</strong> whether you chose landlord or renter.</li>
          <li><strong>If you are a landlord:</strong> the units you add: name, general area, monthly rent, rooms available, move-in date, description and status. If you choose to add one, the unit's street address and map pin (Massachusetts only), and whether renters see an approximate area or the exact location.</li>
          <li><strong>If you are a renter:</strong> your questionnaire answers: budget range, move-in month, area, rooms needed, sleep schedule, cleanliness, noise, guests, pets and smoking. Also any “I'm interested” requests you send, with your note, and any roommate requests you send or receive, with the introduction and the messages you exchange after one is accepted.</li>
          <li><strong>If you use the assistant:</strong> your chat messages, the answers it learns from them (budget, move-in month, areas, distance from campus, rooms, lease length, lifestyle and chores), the results and confirmation cards it showed you, options you save, and a daily count of AI replies.</li>
          <li><strong>If you send a Quick check-in</strong> (the optional survey behind the feedback icon): your answers and comment, whether you were signed in and as a landlord or renter, whether Demo mode was on, the page you opened it from, and the time. Guests can send it without an account. Signed in, it's linked to your account so coHabit Points are awarded only once. It's kept apart from your matching answers and never used for matching.</li>
          <li><strong>coHabit Points:</strong> a record of points awarded to your account and why. They are pilot participation points with no cash value, and they can't be redeemed or exchanged for anything yet.</li>
          <li><strong>To keep you signed in:</strong> one cookie that holds your session. It can't be read by scripts and expires after 7 days without use.</li>
          <li><strong>To limit abuse:</strong> short-lived request counters that include your IP address. They are deleted within about a day.</li>
        </ul>
        <p>Apart from a unit's optional address, we do not ask for street addresses, phone numbers, government IDs, dates of birth, payment details or health information. Please don't put them in names or descriptions.</p>
        <p><strong>Photos from Unsplash:</strong> the photo on the home page and the illustrative photos on demo listings load from Unsplash's image servers, which see your IP address and browser like any website. Nothing about you is sent with them. Real listings and everything else load from coHabit. Demo mode itself is saved with a renter's assistant settings; for anyone else it's remembered only in their browser.</p>
        <p><strong>“Use my location”:</strong> when a renter clicks it, the browser asks for permission. The position is used only in that browser to show nearby listings. It is never sent to coHabit or saved.</p>

        <h2>Who can see it</h2>
        <ul>
          <li><strong>Everyone:</strong> active units' listing details (name, area, rent, rooms, move-in date, description). Never the landlord's name or email.</li>
          <li><strong>A unit's location:</strong> by default renters see only an approximate area, a circle about 500 m wide, and never the street address. Only if the landlord chooses “Exact location” do renters see the pin and the address.</li>
          <li><strong>Only you:</strong> your inactive units, your assistant chat and saved options, and your questionnaire answers. Landlords cannot see your answers. Other renters cannot either, unless you turn on roommate matching.</li>
          <li><strong>Other renters, only if you turn on roommate matching:</strong> renters who also turned it on can see your first name, a compatibility score, and the things you have in common (for example “Both early birds”). They see your budget range, move-in month, area and lifestyle answers only if you tick “Share my details with my matches”, and only when they share theirs too. They see your email address only if you tick the separate box to share it, and then only in Details. All of these are off by default and you can turn them off again at any time.</li>
          <li><strong>A renter you send a roommate request to:</strong> sees your first name, your introduction and what you have in common. They can accept or decline; you can withdraw while it's waiting. Once accepted, you can message each other on coHabit; only the two of you can read those messages. A request doesn't share your email.</li>
          <li><strong>A landlord, only when you click “I'm interested” on their unit:</strong> that landlord sees your name, your email address and the note you wrote, so they can reply. You can withdraw the request at any time and it disappears from their list. Landlords never see your questionnaire answers.</li>
          <li><strong>Renters never see a landlord's name or email</strong> through coHabit. A renter only learns it if the landlord chooses to reply.</li>
          <li><strong>Quick check-in answers:</strong> the coHabit admin sees the answers and comments, whether each came from a renter, a landlord or a guest, and whether Demo mode was on, but not your name or email. The admin can download them as a spreadsheet.</li>
          <li><strong>The coHabit admin:</strong> a list of users with name, email, account type, join date, and either a count of units or whether preferences are saved, plus daily totals of AI replies for the whole site. Not your questionnaire answers or your chat.</li>
        </ul>

        <h2>How we use it</h2>
        <p>Only to run coHabit: to sign you in, show your units or preferences back to you, and match renters to active units. We don't sell or share your information, show ads, or use tracking or analytics cookies. Search and matching run inside coHabit. If you use an AI feature, what it needs is sent to an AI service, as described below.</p>

        <h2 id="assistant">AI features</h2>
        <p>AI features are optional, and the coHabit admin switches them on. They use free AI models through OpenRouter, a service that passes requests to AI model providers: the assistant's replies; filling in the questionnaire or the listing filters from a sentence you write; a draft introduction to a possible roommate; and a clearer listing description for landlords. The admin can also group anonymous Quick check-in comments into themes.</p>
        <p>When you use one, coHabit sends only what it needs to OpenRouter and the model's provider: your chat messages, the answers the assistant has learned and the search results it is explaining, or the sentence or text you asked it to work on. Listings are sent with their public details only. Other renters are sent only as a label (P1, P2…), a compatibility score and what you have in common, and a draft introduction uses a placeholder instead of their name. Names, email addresses and account ids are never sent, yours included. <strong>Free models' providers may keep what they receive and use it to improve their models</strong>, so please don't type personal details. Nothing an AI writes is saved or sent until you confirm it. With AI off, everything works as before and nothing is sent outside coHabit.</p>
        <p>The assistant can't change your saved profile or contact anyone. Those only happen when you click Confirm on a card. Messages containing phone numbers, email addresses, ID or card numbers, or street addresses are refused before they are saved or sent. Your chat is deleted when you clear it or delete your account, or after 90 days without use.</p>

        <h2>Where it is kept</h2>
        <p>coHabit runs on Cloudflare, which stores the database and processes requests on our behalf, and keeps short-term technical logs. Google handles the sign-in step. Maps and place suggestions come from MapTiler: your browser sends it the text you type in a place or address search and the map area you are viewing, but not who you are.</p>

        <h2>Your choices</h2>
        <p>You can edit or delete your units and edit your answers at any time. Deleting your account also deletes your roommate requests and messages. To delete your account and everything saved with it, sign in, click your name in the top bar, and use <a href="/account">Delete my account</a>. It takes effect immediately. You can also remove coHabit's access in your Google Account under Security → Your connections to third-party apps.</p>

        <p class="links"><a href="/terms">Terms of use</a> · <a href="/">Back to home</a></p>
      </article>`,
    };
  }

  function terms() {
    return {
      title: "Terms",
      brand: "",
      html: `
      <article class="prose">
        <h1 tabindex="-1">Terms of use</h1>
        <p class="muted">Last updated October 13, 2026. coHabit is a student project and is offered free of charge.</p>
        <ul>
          <li><strong>Listings are provided by landlords,</strong> or imported from other websites that allow coHabit to show them (tagged External, with a link to the original). Check details on the original listing. coHabit does not verify landlords, units or renters, and is not a party to any lease or agreement. Check details yourself before making any commitment or payment.</li>
          <li><strong>Be accurate and lawful.</strong> Only list units you have the right to offer. Only put a street address in the address field (it is hidden from renters unless you choose exact location). Don't post phone numbers, other people's personal information, or anything discriminatory, misleading or illegal.</li>
          <li><strong>The assistant gives suggestions, not decisions.</strong> It can make mistakes, so check details with the landlord. A suggested room or roommate is not an approval by a landlord or by coHabit. coHabit doesn't match people on personal characteristics such as race, religion, national origin, sex, gender identity, sexual orientation, disability, age, family status or source of income.</li>
          <li><strong>Roommate requests and messages.</strong> Be respectful and honest in introductions and messages, and don't send phone numbers or addresses through coHabit. A request is an introduction only, and an “I'm interested” request doesn't reserve a room.</li>
          <li><strong>coHabit Points</strong> are pilot participation points. They have no cash value, can't be sold, transferred, exchanged or redeemed, and may change or end at any time.</li>
          <li><strong>Matches are suggestions.</strong> They are based on the budget, area, timing and rooms you entered, and are not a recommendation or guarantee.</li>
          <li><strong>No guarantees.</strong> The service is provided as is. It may change, be unavailable, or be shut down, and saved information may be removed.</li>
          <li><strong>Accounts.</strong> We may remove content or accounts that break these terms.</li>
        </ul>
        <p>How your information is handled is described in the <a href="/privacy">privacy policy</a>.</p>
        <p class="links"><a href="/privacy">Privacy policy</a> · <a href="/">Back to home</a></p>
      </article>`,
    };
  }

  function unitStats(u) {
    return `
      <dl class="stats">
        <div><dt>Rent</dt><dd>${money(u.monthly_rent)}/mo</dd></div>
        <div><dt>Rooms</dt><dd>${u.rooms_available}</dd></div>
        <div><dt>Move-in</dt><dd>${fmtDate(u.move_in_date)}</dd></div>
      </dl>`;
  }

  // ── "I'm interested": a renter contacts a unit's landlord ────────────────────
  // Unit ids this renter has already sent a request for (loaded on the renter and listings pages).
  let myInterests = new Set();
  const isRenter = () => !!me.user && me.user.accountType === "renter";

  async function loadMyInterests() {
    if (!isRenter()) return [];
    const { interests } = await api("/api/renter/interests");
    myInterests = new Set(interests.map((i) => i.unitId));
    return interests;
  }

  function interestState(unitId) {
    return myInterests.has(unitId)
      ? `<span class="saved small">Request sent</span><button class="btn btn-small btn-quiet" type="button" data-action="interest-withdraw" data-unit="${esc(unitId)}">Cancel request</button>`
      : `<button class="btn btn-small" type="button" data-action="interest-open" data-unit="${esc(unitId)}">I'm interested</button>`;
  }

  // What goes under a listing card, depending on who is looking.
  function interestFooter(u) {
    if (u.demo) return `<div class="interest" data-interest="${esc(u.id)}"><button class="btn btn-small" type="button" data-action="interest-open" data-unit="${esc(u.id)}">I'm interested (preview)</button><p class="small muted">Demo listing: you can try the request, but nothing is sent.</p></div>`;
    if (u.external) return `<p class="small muted interest">Listed on ${esc(u.source.name)}: contact them through the original listing.</p>`;
    if (u.sample) return `<p class="small muted interest">Sample listing: there is no landlord to contact.</p>`;
    if (!me.user) return `<p class="small interest"><a href="/signin?next=${encodeURIComponent(location.pathname)}">Sign in as a renter</a> to tell the landlord you're interested.</p>`;
    if (!isRenter()) return "";
    return `<div class="interest" data-interest="${esc(u.id)}">${interestState(u.id)}</div>`;
  }

  function interestForm(unitId) {
    const id = esc(unitId);
    return `
      <form class="interest-form" data-unit="${id}" novalidate>
        <label class="small" for="note-${id}">Note to the landlord (optional)</label>
        <textarea id="note-${id}" name="message" maxlength="500" rows="3" placeholder="A line about you and when you'd like to move in"></textarea>
        <p class="hint">${unitId.startsWith("demo-") ? "Demo listing: this is a preview. Nothing will be sent." : `The landlord will see your name and your email (${esc(me.user.email)}) so they can reply. A request doesn't reserve the room. Don't include phone numbers.`}</p>
        <p class="field-error" role="alert"></p>
        <div class="actions">
          <button class="btn btn-small" type="submit">Send</button>
          <button class="btn btn-small btn-quiet" type="button" data-action="interest-cancel" data-unit="${id}">Cancel</button>
        </div>
      </form>`;
  }

  const interestBox = (unitId) => document.querySelector(`[data-interest="${CSS.escape(unitId)}"]`);

  function contactedHtml(interests) {
    if (!interests.length) return emptyState("No landlords contacted yet", "Click “I'm interested” on a room to send the landlord your name, email and a note.");
    return `<ul class="contacted" role="list">${interests
      .map(
        (i) => `
      <li>
        <div>
          <strong>${esc(i.unitName)}</strong> <span class="muted small">${esc(i.unitArea)} · sent ${esc(fmtJoined(i.createdAt))}</span>${i.listed ? "" : ` <span class="badge badge-sample">No longer listed</span>`}
          ${i.message ? `<p class="small desc">“${esc(i.message)}”</p>` : ""}
        </div>
        <button class="btn btn-small btn-quiet" type="button" data-action="interest-withdraw" data-unit="${esc(i.unitId)}">Cancel request</button>
      </li>`
      )
      .join("")}</ul>`;
  }

  async function refreshContacted() {
    const el = document.getElementById("contacted");
    const interests = await loadMyInterests();
    if (el) el.innerHTML = contactedHtml(interests);
  }

  async function sendInterest(form) {
    const unitId = form.dataset.unit;
    const btn = form.querySelector("[type=submit]");
    const errorEl = form.querySelector(".field-error");
    if (unitId.startsWith("demo-")) {
      if (!(await confirmDialog({ title: "Send this request? (preview)", text: "This is a demo listing, so nothing will be sent. On a real listing, the landlord would see your name, email and note.", confirmLabel: "Preview send" }))) return;
      form.closest("[data-interest]").innerHTML = `<p class="small saved">Demo only, nothing sent.</p>`;
      return toast("Demo only, nothing sent.");
    }
    if (!(await confirmDialog({ title: "Send this request?", text: "The landlord will see your name, your email and your note, and can reply by email. A request doesn't reserve the room.", confirmLabel: "Send request" }))) return;
    btn.disabled = true;
    errorEl.textContent = "";
    try {
      await api("/api/renter/interests", { method: "POST", body: { unit_id: unitId, message: form.elements.message.value } });
    } catch (e) {
      if (e.status === 401) return showView(errorView(e));
      if (e.code !== "already_sent") {
        errorEl.textContent = e.message;
        btn.disabled = false;
        return;
      }
    }
    setInterest(unitId, true);
    toast("Request sent. The landlord can reply by email.");
  }

  async function withdrawInterest(unitId) {
    if (!(await confirmDialog({ title: "Cancel this request?", text: "The landlord will no longer see it. You can send a new one later.", confirmLabel: "Cancel request", cancelLabel: "Keep it" }))) return;
    try {
      await api(`/api/renter/interests/${encodeURIComponent(unitId)}`, { method: "DELETE" });
    } catch (e) {
      if (e.status === 401) return showView(errorView(e));
      if (e.status !== 404) return toast(e.message);
    }
    setInterest(unitId, false);
    toast("Request cancelled.");
  }

  async function removeInterest(id, button) {
    if (!(await confirmDialog({ title: "Remove this request?", text: "It disappears from your list. The renter is not notified.", confirmLabel: "Remove" }))) return;
    button.disabled = true;
    try {
      await api(`/api/landlord/interests/${encodeURIComponent(id)}`, { method: "DELETE" });
    } catch (e) {
      if (e.status === 401) return showView(errorView(e));
      if (e.status !== 404) {
        button.disabled = false;
        return toast(e.message);
      }
    }
    setFlash("Request removed.");
    render(false);
  }

  // ── Maps and place search (MapTiler; Massachusetts only) ─────────────────────
  // Map tiles and place suggestions come straight from MapTiler with a browser key that only
  // works on this site's address. A renter's own location never leaves the browser.
  const MA_BBOX = [-73.51, 41.18, -69.85, 42.89];
  const GREATER_BOSTON = { center: [-71.11, 42.37], zoom: 9.6 };
  const MAPLIBRE = "https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/";
  const PLACE_TYPES = "municipality,municipal_district,locality,neighbourhood,postal_code,place";
  const inMA = ([lng, lat]) => lng >= MA_BBOX[0] && lng <= MA_BBOX[2] && lat >= MA_BBOX[1] && lat <= MA_BBOX[3];

  let mapKey; // undefined until asked; null when maps aren't set up
  async function getMapKey() {
    if (mapKey === undefined) {
      try {
        mapKey = (await api("/api/config")).maptilerKey || null;
      } catch {
        mapKey = null;
      }
    }
    return mapKey;
  }

  let maplibreLoading = null;
  function loadMapLibre() {
    if (window.maplibregl) return Promise.resolve(window.maplibregl);
    if (!maplibreLoading) {
      maplibreLoading = new Promise((resolve, reject) => {
        const css = document.createElement("link");
        css.rel = "stylesheet";
        css.href = MAPLIBRE + "maplibre-gl.css";
        document.head.append(css);
        const js = document.createElement("script");
        js.src = MAPLIBRE + "maplibre-gl.js";
        js.onload = () => resolve(window.maplibregl);
        js.onerror = () => {
          maplibreLoading = null;
          reject(new Error("The map couldn't load."));
        };
        document.head.append(js);
      });
    }
    return maplibreLoading;
  }

  async function createMap(container, view = GREATER_BOSTON) {
    const key = await getMapKey();
    if (!key) throw new Error("Maps aren't set up yet.");
    const maplibregl = await loadMapLibre();
    const map = new maplibregl.Map({
      container,
      style: `https://api.maptiler.com/maps/streets-v2/style.json?key=${encodeURIComponent(key)}`,
      center: view.center,
      zoom: view.zoom,
      maxBounds: [[MA_BBOX[0] - 0.6, MA_BBOX[1] - 0.4], [MA_BBOX[2] + 0.6, MA_BBOX[3] + 0.4]],
      attributionControl: { compact: true },
      cooperativeGestures: true,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    // The free MapTiler plan asks for its logo, linked, on every map.
    container.insertAdjacentHTML(
      "beforeend",
      `<a class="maptiler-logo" href="https://www.maptiler.com/copyright/" target="_blank" rel="noopener"><img src="https://api.maptiler.com/resources/logo.svg" alt="MapTiler" width="67" height="20" /></a>`
    );
    await new Promise((resolve, reject) => {
      let loaded = false;
      map.once("load", () => {
        loaded = true;
        resolve();
      });
      map.on("error", (e) => {
        if (!loaded) reject(e.error || new Error("The map couldn't load."));
      });
      setTimeout(() => !loaded && reject(new Error("The map took too long to load.")), 15000);
    });
    return map;
  }

  function km([lng1, lat1], [lng2, lat2]) {
    const r = Math.PI / 180;
    const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(a));
  }
  const fmtKm = (d) => (d < 1 ? "under 1 km" : `${d < 10 ? d.toFixed(1) : Math.round(d)} km`);

  function circlePolygon([lng, lat], radiusM, steps = 48) {
    const dLat = radiusM / 111320;
    const dLng = radiusM / (111320 * Math.cos((lat * Math.PI) / 180));
    const ring = [];
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * 2 * Math.PI;
      ring.push([lng + dLng * Math.cos(t), lat + dLat * Math.sin(t)]);
    }
    return { type: "Polygon", coordinates: [ring] };
  }

  const inMassachusettsFeature = (f) => /Massachusetts/.test(f.place_name || "") || (f.context || []).some((c) => c.text === "Massachusetts");
  // The town is the part just before "Massachusetts", e.g. "415 South Street, Waltham, Massachusetts 02453".
  function townOf(f) {
    const parts = String(f.place_name || "").split(",").map((p) => p.trim());
    const i = parts.findIndex((p) => /Massachusetts/.test(p));
    if (i > 0) return parts[i - 1];
    const ctx = (f.context || []).find((c) => /^municipality\b/.test(String(c.id || "")));
    return ctx ? ctx.text : f.text;
  }

  async function searchPlaces(query, types, signal) {
    const key = await getMapKey();
    if (!key) throw new Error("unavailable");
    const params = new URLSearchParams({
      key,
      country: "us",
      bbox: MA_BBOX.join(","),
      proximity: GREATER_BOSTON.center.join(","),
      types,
      autocomplete: "true",
      limit: "6",
      language: "en",
    });
    const res = await fetch(`https://api.maptiler.com/geocoding/${encodeURIComponent(query)}.json?${params}`, { signal });
    if (!res.ok) throw new Error(`search ${res.status}`);
    const data = await res.json();
    return (data.features || [])
      .filter((f) => Array.isArray(f.center) && inMA(f.center) && inMassachusettsFeature(f))
      .map((f) => ({
        label: String(f.place_name || f.text).replace(/,\s*United States( of America)?$/, ""),
        center: f.center,
        bbox: f.bbox,
        town: townOf(f),
      }))
      .filter((p, i, all) => !/^\d{5}-\d{4}\b/.test(p.label) && all.findIndex((q) => q.label === p.label) === i); // no ZIP+4 or duplicates
  }

  // A text box with place suggestions. Arrow keys move, Enter picks, Escape closes.
  function placeField({ id, label, placeholder, value = "", hint = "", errorId = "" }) {
    const described = [hint ? `${id}-hint` : "", errorId].filter(Boolean).join(" ");
    return `
      <div class="field place-field">
        <label for="${id}">${label}</label>
        <input id="${id}" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-list"
          autocomplete="off" spellcheck="false" placeholder="${esc(placeholder)}" value="${esc(value)}"${described ? ` aria-describedby="${described}"` : ""} />
        <ul class="place-list" id="${id}-list" role="listbox" hidden></ul>
        ${hint ? `<p class="hint" id="${id}-hint">${hint}</p>` : ""}
        ${errorId ? `<p class="field-error" id="${errorId}"></p>` : ""}
      </div>`;
  }

  function attachPlaceField(input, { types, onPick, onType, onEnterWithoutPick, onUnavailable }) {
    const list = document.getElementById(input.getAttribute("aria-controls"));
    let items = [];
    let active = -1;
    let timer;
    let controller;
    let seq = 0;
    const close = () => {
      list.hidden = true;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      active = -1;
    };
    const show = () => {
      list.innerHTML = items
        .map((it, i) => `<li role="option" id="${list.id}-${i}" data-i="${i}" aria-selected="${i === active}">${esc(it.label)}</li>`)
        .join("");
      list.hidden = !items.length;
      input.setAttribute("aria-expanded", String(items.length > 0));
      if (active >= 0) input.setAttribute("aria-activedescendant", `${list.id}-${active}`);
      else input.removeAttribute("aria-activedescendant");
    };
    const pick = (i) => {
      const it = items[i];
      if (!it) return;
      input.value = it.label;
      close();
      onPick(it);
    };
    input.addEventListener("input", () => {
      if (onType) onType(input.value);
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 2) {
        items = [];
        close();
        return;
      }
      timer = setTimeout(async () => {
        const mine = ++seq;
        if (controller) controller.abort();
        controller = new AbortController();
        try {
          const found = await searchPlaces(q, types, controller.signal);
          if (mine !== seq) return;
          items = found;
          active = -1;
          show();
        } catch (e) {
          if (e.name === "AbortError" || mine !== seq) return;
          items = [];
          close();
          if (onUnavailable) onUnavailable();
        }
      }, 250);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" && items.length) {
        e.preventDefault();
        active = (active + 1) % items.length;
        show();
      } else if (e.key === "ArrowUp" && items.length) {
        e.preventDefault();
        active = (active - 1 + items.length) % items.length;
        show();
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (!list.hidden && items.length) pick(active >= 0 ? active : 0);
        else if (onEnterWithoutPick) onEnterWithoutPick(input.value);
      } else if (e.key === "Escape") close();
    });
    list.addEventListener("mousedown", (e) => {
      const li = e.target.closest("[data-i]");
      if (!li) return;
      e.preventDefault();
      pick(Number(li.dataset.i));
    });
    input.addEventListener("blur", () => setTimeout(close, 150));
  }

  // An imported listing: labeled External, links to its source, never "contact the landlord here".
  const rentBasisLabel = (b) => (b === "unit" ? "whole unit" : b === "room" ? "per room" : "basis not stated");
  const roomsLabel = (n) => (n == null ? "Not listed" : n === 0 ? "Studio" : String(n));
  function sourceDateLine(u) {
    const s = u.source;
    const when = s.updatedDate ? `Updated ${fmtDate(s.updatedDate)}` : s.postedDate ? `Posted ${fmtDate(s.postedDate)}` : "No posting date given";
    return `${when} on ${esc(s.name)} · retrieved ${fmtDate(s.retrievedDate)}`;
  }
  function externalCard(u) {
    return `
      <li>
        <article class="card card-external" id="listing-${esc(u.id)}" tabindex="-1">
          <div class="card-top">
            <span class="icon-tile">${icon("building", 20)}</span>
            <span class="card-tags"><span class="tag tag-external" title="Imported from ${esc(u.source.name)} with permission">External</span></span>
          </div>
          <div>
            <h2 class="card-title">${esc(u.name)}</h2>
            <p class="muted small">${esc(u.area)}${u.distanceKm != null ? ` · ${fmtKm(u.distanceKm)} away` : ""}</p>
            ${u.address && u.address !== u.name ? `<p class="small">${esc(u.address)}</p>` : ""}
          </div>
          <hr />
          <dl class="stats">
            <div><dt>Rent</dt><dd>${u.monthly_rent != null ? `${money(u.monthly_rent)}/mo` : "Not listed"}</dd><dd class="stat-note">${u.monthly_rent != null ? rentBasisLabel(u.rent_basis) : ""}</dd></div>
            <div><dt>Beds</dt><dd>${roomsLabel(u.bedrooms)}</dd></div>
            <div><dt>Baths</dt><dd>${u.bathrooms == null ? "Not listed" : u.bathrooms}</dd></div>
            <div><dt>Available</dt><dd>${u.move_in_date ? fmtDate(u.move_in_date) : "Not listed"}</dd></div>
          </dl>
          ${u.fees ? `<p class="small muted">Fees: ${esc(u.fees)}</p>` : ""}
          <p class="small muted">${sourceDateLine(u)}</p>
          <a class="card-link" href="${esc(u.source.url)}" target="_blank" rel="noopener noreferrer">View on ${esc(u.source.name)} ${icon("right", 16)}</a>
        </article>
      </li>`;
  }

  function listingCard(u, extra = "") {
    if (u.external) return externalCard(u);
    return `
      <li>
        <article class="card" id="listing-${esc(u.id)}" tabindex="-1">
          <div class="card-top">
            <span class="icon-tile">${icon("house", 20)}</span>
            <span class="card-tags">${u.sample ? `<span class="tag" title="Fictional listing for demonstration">Sample</span>` : ""}${extra}</span>
          </div>
          <div>
            <h2 class="card-title">${esc(u.name)}</h2>
            <p class="muted small">${esc(u.area)}${u.distanceKm != null ? ` · ${fmtKm(u.distanceKm)} away` : ""}</p>
            ${u.location && u.location.precision === "exact" && u.location.address ? `<p class="small">${esc(u.location.address)}</p>` : ""}
          </div>
          ${u.description ? `<p class="small desc">${esc(u.description)}</p>` : ""}
          <hr />
          ${unitStats(u)}
          ${interestFooter(u)}
        </article>
      </li>`;
  }

  // ── Listings: place search, "Use my location", map ───────────────────────────
  const sortSelect = (id, value, options) =>
    `<label class="sort" for="${id}"><span>Sort by</span><select id="${id}">${options
      .map(([v, l]) => `<option value="${v}"${v === value ? " selected" : ""}>${l}</option>`)
      .join("")}</select></label>`;
  // Imported listings can lack a rent or a date; those sort last.
  const nullsLast = (x, y, compare) => (x == null ? (y == null ? 0 : 1) : y == null ? -1 : compare(x, y));
  const byRent = (a, b) => nullsLast(a.monthly_rent, b.monthly_rent, (x, y) => x - y);
  const byDate = (a, b) => nullsLast(a.move_in_date, b.move_in_date, (x, y) => x.localeCompare(y));

  let lastListings = [];
  let listingSort = "date";
  let listingQuery = ""; // typed text: plain search when no place is picked
  let searchPoint = null; // { center: [lng, lat], label, radiusKm, mine } — "mine" is the renter's device location, memory only
  let listingMap = null;
  let mapMarkers = [];
  let mapOpen = false;

  const sortOptions = () =>
    (searchPoint ? [["near", "Nearest first"]] : []).concat([
      ["date", "Soonest move-in"],
      ["rent", "Lowest rent"],
    ]);

  function visibleListings() {
    if (listingDemo) return filteredDemoListings();
    const q = listingQuery.trim().toLowerCase();
    let list = lastListings.map((u) => ({
      ...u,
      distanceKm: searchPoint && u.location ? km(searchPoint.center, [u.location.lng, u.location.lat]) : null,
    }));
    if (searchPoint) list = list.filter((u) => u.distanceKm != null && u.distanceKm <= searchPoint.radiusKm);
    else if (q) list = list.filter((u) => `${u.area} ${u.name}`.toLowerCase().includes(q));
    const order = listingSort === "near" && searchPoint ? (a, b) => a.distanceKm - b.distanceKm : listingSort === "rent" ? byRent : byDate;
    return list.sort(order);
  }

  function listingsGrid() {
    const list = visibleListings();
    const count = document.getElementById("listing-count");
    if (count) {
      const summary = searchPoint
        ? `${plural(list.length, "listing", "listings")} within ${searchPoint.radiusKm} km of ${esc(searchPoint.label)}`
        : listingQuery.trim()
          ? `${plural(list.length, "listing", "listings")} for “${esc(listingQuery.trim())}”`
          : "";
      count.innerHTML = summary ? `${summary} <button class="link-button" type="button" data-action="clear-search">Clear</button>` : "";
    }
    if (mapOpen) drawListingMarkers(list);
    if (!list.length)
      return emptyState(
        searchPoint ? "No listings nearby" : "No listings match your search",
        searchPoint ? "Try a nearby city or a ZIP code, or clear the search to see everything." : "Try a different area, or clear the search to see everything.",
        `<button class="btn btn-quiet" type="button" data-action="clear-search">Clear search</button>`
      );
    return `<ul class="grid" role="list">${list.map((u) => listingCard(u)).join("")}</ul>`;
  }

  function refreshListings() {
    const grid = document.getElementById("listing-grid");
    if (grid) grid.innerHTML = listingDemo ? demoListingsGrid() : listingsGrid();
    const sort = document.getElementById("listing-sort");
    if (sort) {
      sort.innerHTML = sortOptions().map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
      sort.value = listingSort;
    }
  }

  function setLocationMsg(text) {
    const el = document.getElementById("location-msg");
    if (el) el.textContent = text;
  }

  // Search radius from the size of the picked place: a ZIP or neighborhood is small, a city larger.
  function radiusFor(place) {
    if (!Array.isArray(place.bbox) || place.bbox.length !== 4) return 5;
    const half = km([place.bbox[0], place.bbox[1]], [place.bbox[2], place.bbox[3]]) / 2;
    return Math.min(15, Math.max(3, Math.round(half + 2)));
  }

  function mountListings() {
    const input = document.getElementById("place-search");
    if (!input) return;
    attachPlaceField(input, {
      types: PLACE_TYPES,
      onPick: (place) => {
        searchPoint = { center: place.center, label: place.label.split(",")[0], radiusKm: radiusFor(place) };
        storeSearchArea(AREA_SHAPE.test(searchPoint.label) ? searchPoint.label : place.town);
        listingQuery = "";
        listingSort = "near";
        setLocationMsg("");
        refreshListings();
      },
      onType: (text) => {
        searchPoint = null;
        listingQuery = text;
        if (listingSort === "near") listingSort = "date";
        refreshListings();
      },
      onUnavailable: () => setLocationMsg("Place suggestions aren't available right now. Typing still searches listing names and areas."),
    });
  }

  async function listings() {
    if (demoOn()) return demoListingsPage();
    listingDemo = false;
    const [{ listings }] = await Promise.all([api("/api/listings"), loadMyInterests()]);
    lastListings = listings;
    listingQuery = "";
    searchPoint = null;
    mapOpen = false;
    if (listingSort === "near") listingSort = "date";
    const hasSample = listings.some((u) => u.sample);
    return {
      title: "Listings",
      mount: () => {
        mountListings();
        openListingMap();
      },
      html: `
      <div class="heading-row">
        <div class="heading">
          <h1 tabindex="-1">Listings</h1>
          <p class="muted">${plural(listings.length, "room listing", "room listings")} in Massachusetts.${me.user ? "" : ` Looking for a room? <a href="/signin?next=/rooms">See which ones match you</a>.`}</p>
        </div>
        ${demoSwitchHtml()}
      </div>
      ${hasSample ? `<div class="notice notice-info" role="note"><span>Listings tagged <span class="tag">Sample</span> are fictional and can't be contacted.</span></div>` : ""}
      ${listings.some((u) => u.external) ? `<div class="notice notice-info" role="note"><span>Listings tagged <span class="tag tag-external">External</span> come from other websites that allow coHabit to show them. Contact them through the original listing.</span></div>` : ""}
      ${
        listings.length
          ? `<div class="toolbar">
        ${placeField({ id: "place-search", label: "City, neighborhood or ZIP", placeholder: "Somerville, Back Bay or 02139" })}
        <div class="toolbar-actions">
          <button class="btn btn-quiet" type="button" data-action="use-location">Use my location</button>
          ${sortSelect("listing-sort", listingSort, sortOptions())}
        </div>
      </div>
      <p class="location-msg" id="location-msg" role="status"></p>
      <p class="muted small" id="listing-count" role="status"></p>
      <div class="map-panel" id="listing-map" role="region" aria-label="Map of listings"><div class="map-canvas" id="listing-map-canvas"></div></div>
      <div id="listing-grid">${listingsGrid()}</div>`
          : emptyState("No listings yet", "When a landlord adds an active unit, it shows up here.", `<a class="btn btn-quiet" href="/">Back to home</a>`)
      }`,
    };
  }

  // The map is always shown above the list. It loads after the list, so the list never waits for it.
  async function openListingMap() {
    const canvas = document.getElementById("listing-map-canvas");
    if (!canvas) return;
    if (listingMap) {
      try {
        listingMap.remove(); // the map from a previous visit to this page
      } catch {}
      listingMap = null;
    }
    mapOpen = true;
    canvas.innerHTML = `<div class="loading" role="status"><span class="spinner" aria-hidden="true"></span>Loading map…</div>`;
    try {
      const map = await createMap(canvas);
      if (!document.body.contains(canvas)) return map.remove(); // left the page while it loaded
      canvas.querySelector(".loading")?.remove();
      listingMap = map;
      drawListingMarkers(visibleListings());
    } catch {
      if (document.body.contains(canvas))
        canvas.innerHTML = `<div class="map-msg">${emptyState("The map isn't available right now", "The list below still works, and you can search by city, neighborhood or ZIP.")}</div>`;
    }
  }

  function drawListingMarkers(list) {
    const maplibregl = window.maplibregl;
    if (!listingMap || !maplibregl || !document.body.contains(listingMap.getContainer())) return;
    mapMarkers.forEach((m) => m.remove());
    mapMarkers = [];
    const located = list.filter((u) => u.location);
    const areas = {
      type: "FeatureCollection",
      features: located
        .filter((u) => u.location.precision === "approximate")
        .map((u) => ({ type: "Feature", properties: {}, geometry: circlePolygon([u.location.lng, u.location.lat], u.location.radiusM) })),
    };
    const source = listingMap.getSource("areas");
    if (source) source.setData(areas);
    else {
      listingMap.addSource("areas", { type: "geojson", data: areas });
      listingMap.addLayer({ id: "areas-fill", type: "fill", source: "areas", paint: { "fill-color": "#1d4fbf", "fill-opacity": 0.12 } });
      listingMap.addLayer({ id: "areas-line", type: "line", source: "areas", paint: { "line-color": "#1d4fbf", "line-opacity": 0.45, "line-width": 1 } });
    }
    for (const u of located) {
      const pin = document.createElement("button");
      pin.type = "button";
      pin.className = "map-pin" + (u.demo ? " map-pin-demo" : u.sample ? " map-pin-sample" : u.external ? " map-pin-external" : "");
      pin.dataset.id = u.id;
      const pinLabel = `${u.name}, ${u.monthly_rent != null ? money(u.monthly_rent) + " a month" : "rent not listed"}${u.demo ? ", demo listing, made up" : u.sample ? ", sample listing" : u.external ? ", external listing" : ""}. Show details.`;
      const where = u.location.precision === "exact" ? esc(u.location.address || "Exact location") : u.demo ? "Made-up spot, approximate area" : "Approximate area";
      const popup = new maplibregl.Popup({ offset: 14, maxWidth: "260px" }).setHTML(
        `<div class="map-popup">${u.demo ? demoListingTag : u.sample ? `<span class="tag">Sample</span>` : u.external ? `<span class="tag tag-external">External · ${esc(u.source.name)}</span>` : ""}<strong>${esc(u.name)}</strong><span>${u.monthly_rent != null ? `${u.demo ? shareLine(u) : `${money(u.monthly_rent)}/mo`}${u.external ? " " + rentBasisLabel(u.rent_basis) : ""}` : "Rent not listed"} · ${esc(u.area)}</span><span class="muted small">${where}</span><button class="btn btn-small" type="button" data-action="jump-listing" data-id="${esc(u.id)}">View listing</button></div>`
      );
      const marker = new maplibregl.Marker({ element: pin }).setLngLat([u.location.lng, u.location.lat]).setPopup(popup).addTo(listingMap);
      pin.setAttribute("aria-label", pinLabel); // the map library overwrites it
      mapMarkers.push(marker);
    }
    if (searchPoint && searchPoint.mine) {
      const dot = document.createElement("span");
      dot.className = "me-dot";
      dot.title = "You are here (not saved)";
      mapMarkers.push(new maplibregl.Marker({ element: dot }).setLngLat(searchPoint.center).addTo(listingMap));
    }
    const points = located.map((u) => [u.location.lng, u.location.lat]).concat(searchPoint ? [searchPoint.center] : []);
    if (points.length) {
      const bounds = points.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(points[0], points[0]));
      listingMap.fitBounds(bounds, { padding: 48, maxZoom: 13, duration: 0 });
    } else listingMap.jumpTo(GREATER_BOSTON);
  }

  function jumpToListing(id) {
    mapMarkers.forEach((m) => m.getPopup() && m.getPopup().isOpen() && m.togglePopup());
    const card = document.getElementById(`listing-${id}`);
    if (!card) return;
    card.scrollIntoView({ behavior: "smooth", block: "center" });
    card.classList.add("highlight");
    card.focus({ preventScroll: true });
    setTimeout(() => card.classList.remove("highlight"), 2500);
  }

  // Asks the browser for permission only when the button is clicked. The position is used here
  // to sort and filter, then forgotten: it is never sent to coHabit's server or saved.
  function useMyLocation(button) {
    if (!("geolocation" in navigator) || !window.isSecureContext) {
      setLocationMsg("This browser can't share your location here. Search by city, neighborhood or ZIP instead.");
      return;
    }
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "Finding you…";
    setLocationMsg("");
    const done = () => {
      button.disabled = false;
      button.textContent = label;
    };
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        done();
        const here = [pos.coords.longitude, pos.coords.latitude];
        if (!inMA(here)) {
          setLocationMsg("You seem to be outside Massachusetts. coHabit only lists rooms in Massachusetts for now, so search for a city instead.");
          return;
        }
        searchPoint = { center: here, label: "your location", radiusKm: 8, mine: true };
        listingQuery = "";
        listingSort = "near";
        const input = document.getElementById("place-search");
        if (input) input.value = "";
        setLocationMsg("Showing listings near you. Your location stays in this browser and isn't saved.");
        refreshListings();
      },
      (err) => {
        done();
        setLocationMsg(
          err.code === 1
            ? "Location access was declined. You can still search by city, neighborhood or ZIP."
            : "Your location isn't available right now. Search by city, neighborhood or ZIP instead."
        );
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 }
    );
  }

  function clearListingSearch() {
    searchPoint = null;
    listingQuery = "";
    if (listingSort === "near") listingSort = "date";
    const input = document.getElementById("place-search");
    if (input) input.value = "";
    setLocationMsg("");
    refreshListings();
  }

  // ── Sample (fictional) dashboard and tenant page ─────────────────────────────
  function sampleDashboard() {
    const tenantTotal = sample.reduce((sum, p) => sum + p.tenants.length, 0);
    const ending = sample.filter((p) => p.status !== "All clear").length;
    const cards = sample
      .map(
        (p) => `
      <li>
        <a class="card" href="/properties/${encodeURIComponent(p.id)}">
          <div class="card-top">
            <span class="icon-tile">${icon("house", 20)}</span>
            <span class="card-tags"><span class="tag">Sample</span>${samplePill(p.status)}</span>
          </div>
          <div>
            <h2 class="card-title">${esc(p.address)}</h2>
            <p class="muted small">${esc(p.city)}</p>
          </div>
          <hr />
          <dl class="stats">
            <div><dt>Tenants</dt><dd>${p.tenants.length}</dd></div>
            <div><dt>Lease ends</dt><dd>${esc(p.leaseEnd)}</dd></div>
          </dl>
          <span class="card-link">View tenants ${icon("chevron", 16)}</span>
        </a>
      </li>`
      )
      .join("");

    return {
      title: "Sample dashboard",
      html: `
      ${sampleNotice(`<a href="/landlord">Open your own dashboard</a>`)}
      <div class="heading">
        <h1 tabindex="-1">Sample landlord dashboard</h1>
        <p class="muted">Choose a property to see who lives there.</p>
      </div>
      <dl class="tiles">
        ${tile("Properties", sample.length)}
        ${tile("Tenants", tenantTotal)}
        ${tile("Leases ending soon", ending)}
      </dl>
      <ul class="grid" role="list">${cards}</ul>`,
    };
  }

  const sampleBack = `<a class="back" href="/sample">${icon("left", 16)} Sample dashboard</a>`;

  function samplePropertyPage(p) {
    const rows = p.tenants
      .map(
        (t) => `
        <tr>
          <td><span class="person"><span class="avatar" aria-hidden="true">${esc(initials(t.name))}</span><span class="name">${esc(t.name)}</span></span></td>
          <td data-label="Room" class="room">${esc(t.room)}</td>
          <td data-label="Email"><a href="mailto:${esc(t.email)}">${esc(t.email)}</a></td>
          <td data-label="Phone"><a href="tel:${esc(t.phone.replace(/[^\d+]/g, ""))}">${esc(t.phone)}</a></td>
        </tr>`
      )
      .join("");

    return {
      title: p.address,
      html: `
      ${sampleBack}
      ${sampleNotice()}
      <div class="title-block">
        <div class="title-row">
          <h1 tabindex="-1">${esc(p.address)}</h1>
          ${samplePill(p.status)}
        </div>
        <p class="muted">${esc(p.city)}</p>
      </div>
      <dl class="tiles">
        ${tile("Lease end date", esc(p.leaseEnd))}
        ${tile("Tenants", p.tenants.length, "living here")}
      </dl>
      <section aria-labelledby="tenants-heading">
        <div class="section-heading">
          <h2 id="tenants-heading">Tenants</h2>
          <span class="muted small">${plural(p.tenants.length, "person", "people")}</span>
        </div>
        ${
          p.tenants.length
            ? `<table class="tenants">
          <thead><tr><th scope="col">Name</th><th scope="col">Room</th><th scope="col">Email</th><th scope="col">Phone</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>`
            : emptyState("No tenants listed", "This sample property has no tenants.")
        }
      </section>`,
    };
  }

  // ── Welcome: one-time landlord / renter choice ───────────────────────────────
  function welcome() {
    const params = new URLSearchParams(location.search);
    const next = params.get("next") || "";
    if (!me.user && params.get("error"))
      return messageView("This link has expired", "Confirmation links work once and for 24 hours. Sign in with your email and password and we'll send you a new one.", `<a class="btn" href="/signin">Sign in</a>`);
    if (!me.user) return signInView(next || "/welcome");
    const t = me.user.accountType;
    // From the renter sign-up screen's Google button: they chose the renter path there, so no second question.
    if (!t && takeRenterIntent())
      return (async () => {
        try {
          await api("/api/me/account-type", { method: "POST", body: { accountType: "renter" } });
        } catch (e) {
          if (e.code !== "already_chosen") throw e;
        }
        await loadMe();
        return welcome();
      })();
    if (t === "renter") {
      if (me.setupPending) navigate("/setup/basics", true);
      else {
        const to = renterLanding(next);
        clearReturn();
        navigate(to, true);
      }
      return null;
    }
    if (t) {
      const allowed = t === "landlord" ? ["/landlord"] : ["/assistant", "/renter"];
      navigate(allowed.some((p) => next.startsWith(p)) ? next : allowed[0], true);
      return null;
    }
    return {
      title: "Welcome",
      brand: "",
      html: `
      <div class="home">
        <div class="hero">
          <p class="eyebrow">One quick question</p>
          <h1 tabindex="-1">Welcome, ${esc(me.user.name.split(" ")[0])}</h1>
          <p class="lead">How will you use coHabit? You can't change this later.</p>
        </div>
        <div class="choices${rememberedPath() === "renter" ? " choices-flip" : ""}">
          <button class="choice" type="button" data-action="choose-type" data-type="landlord">
            <span class="choice-top"><span class="choice-icon">${icon("building", 24)}</span></span>
            <span class="choice-text"><span class="choice-title">I'm a landlord</span><span class="choice-desc">I have rooms or units to list.</span></span>
            <span class="choice-cta">Continue as landlord ${icon("right", 16)}</span>
          </button>
          <button class="choice" type="button" data-action="choose-type" data-type="renter">
            <span class="choice-top"><span class="choice-icon">${icon("user", 24)}</span></span>
            <span class="choice-text"><span class="choice-title">I'm a renter</span><span class="choice-desc">I'm looking for a room and housemates.</span></span>
            <span class="choice-cta">Continue as renter ${icon("right", 16)}</span>
          </button>
        </div>
        <p class="form-error" id="choose-error" role="alert"></p>
      </div>`,
    };
  }

  async function chooseType(type, button) {
    const errorEl = document.getElementById("choose-error");
    document.querySelectorAll("[data-action=choose-type]").forEach((b) => (b.disabled = true));
    try {
      await api("/api/me/account-type", { method: "POST", body: { accountType: type } });
    } catch (e) {
      if (e.code !== "already_chosen") {
        errorEl.textContent = e.message;
        document.querySelectorAll("[data-action=choose-type]").forEach((b) => (b.disabled = false));
        return;
      }
    }
    await loadMe();
    render(true);
  }

  // ── Landlord: dashboard → unit page (details + interested renters) → dashboard ─
  const requestsLabel = (n) => (n ? plural(n, "request", "requests") : "No requests yet");

  async function landlordDashboard() {
    const blocked = gate("landlord");
    if (blocked !== undefined) return blocked;
    const [{ units }, { interests }] = await Promise.all([api("/api/landlord/units"), api("/api/landlord/interests")]);
    const active = units.filter((u) => u.status === "active").length;
    const perUnit = new Map();
    for (const i of interests) perUnit.set(i.unitId, (perUnit.get(i.unitId) || 0) + 1);
    const cards = units
      .map((u) => {
        const n = perUnit.get(u.id) || 0;
        return `
      <li>
        <a class="card" href="/landlord/units/${encodeURIComponent(u.id)}">
          <div class="card-top">
            <span class="icon-tile">${icon("house", 20)}</span>
            ${statusPill(u.status)}
          </div>
          <div>
            <h2 class="card-title">${esc(u.name)}</h2>
            <p class="muted small">${esc(u.area)}</p>
          </div>
          <hr />
          ${unitStats(u)}
          <span class="card-link">${n ? `${requestsLabel(n)} · view` : "View unit"} ${icon("chevron", 16)}</span>
        </a>
      </li>`;
      })
      .join("");
    const recent = interests
      .slice(0, 5)
      .map(
        (i) => `
      <li>
        <span class="person"><span class="avatar" aria-hidden="true">${esc(initials(i.renterName || i.renterEmail))}</span>
          <span><span class="name">${esc(i.renterName)}</span><span class="muted small block">${esc(i.unitName)} · ${esc(fmtJoined(i.createdAt))}</span></span></span>
        <a class="btn btn-small btn-quiet" href="/landlord/units/${encodeURIComponent(i.unitId)}">View</a>
      </li>`
      )
      .join("");
    return {
      title: "Dashboard",
      html: `
      <div class="heading-row">
        <div class="heading">
          <h1 tabindex="-1">Your units</h1>
          <p class="muted">Choose a unit to see its details and the renters interested in it.</p>
        </div>
        <a class="btn" href="/landlord/units/new">${icon("plus", 18)} Add a unit</a>
      </div>
      ${
        units.length
          ? `<dl class="tiles">
        ${tile("Units", units.length)}
        ${tile("Active", active, "visible to renters")}
        ${tile("Requests", interests.length, "from renters")}
      </dl>
      <ul class="grid" role="list">${cards}</ul>
      <section aria-labelledby="recent-heading">
        <div class="section-heading"><h2 id="recent-heading">Recent requests</h2></div>
        ${
          interests.length
            ? `<ul class="rows" role="list">${recent}</ul>${interests.length > 5 ? `<p class="hint">Showing the 5 newest. Open a unit to see all of its requests.</p>` : ""}`
            : emptyState("No requests yet", "When a renter clicks “I'm interested” on one of your active units, they appear here with their name, email and note.")
        }
      </section>`
          : emptyState(
              "Add your first unit",
              "List a room or unit with its area, rent and move-in date. Active units are shown to renters right away.",
              `<a class="btn" href="/landlord/units/new">${icon("plus", 18)} Add a unit</a><a class="btn btn-quiet" href="/sample">View a sample dashboard</a>`
            )
      }`,
    };
  }

  async function unitPage(id) {
    const blocked = gate("landlord");
    if (blocked !== undefined) return blocked;
    const [{ unit: u }, { interests }] = await Promise.all([api(`/api/landlord/units/${encodeURIComponent(id)}`), api("/api/landlord/interests")]);
    const mine = interests.filter((i) => i.unitId === u.id);
    const people = mine
      .map(
        (i) => `
      <li class="request">
        <div class="request-top">
          <span class="person"><span class="avatar" aria-hidden="true">${esc(initials(i.renterName || i.renterEmail))}</span>
            <span><span class="name">${esc(i.renterName)}</span><a class="small block" href="mailto:${esc(i.renterEmail)}">${esc(i.renterEmail)}</a></span></span>
          <span class="muted small">${esc(fmtJoined(i.createdAt))}</span>
        </div>
        <p class="request-note">${i.message ? `“${esc(i.message)}”` : `<span class="muted">No note.</span>`}</p>
        <div class="actions">
          <a class="btn btn-small" href="mailto:${esc(i.renterEmail)}">Reply by email</a>
          <button class="btn btn-small btn-quiet" type="button" data-action="interest-remove" data-id="${esc(i.id)}">Remove</button>
        </div>
      </li>`
      )
      .join("");
    return {
      title: u.name,
      html: `
      <a class="back" href="/landlord">${icon("left", 16)} Dashboard</a>
      <div class="heading-row">
        <div class="title-block">
          <div class="title-row">
            <h1 tabindex="-1">${esc(u.name)}</h1>
            ${statusPill(u.status)}
          </div>
          <p class="muted">${esc(u.area)}${u.status === "active" ? "" : " · hidden from renters"}</p>
        </div>
        <a class="btn" href="/landlord/units/${encodeURIComponent(u.id)}/edit">Edit unit</a>
      </div>
      <dl class="tiles">
        ${tile("Rent", money(u.monthly_rent), "per room, per month")}
        ${tile("Rooms available", u.rooms_available)}
        ${tile("Move-in date", fmtDate(u.move_in_date))}
      </dl>
      ${u.description ? `<section aria-labelledby="desc-heading"><div class="section-heading"><h2 id="desc-heading">Description</h2></div><p class="desc">${esc(u.description)}</p></section>` : ""}
      <section aria-labelledby="loc-heading">
        <div class="section-heading"><h2 id="loc-heading">Location</h2></div>
        ${
          u.lat != null
            ? `<p>${esc(u.address)}</p><p class="muted small">Renters see ${u.location_precision === "exact" ? "the exact pin and this address" : "an approximate area about 500 m wide, without the street address"}.</p>`
            : emptyState("No location yet", "Add a street address so renters can find this unit on the map and by distance.", `<a class="btn btn-quiet" href="/landlord/units/${encodeURIComponent(u.id)}/edit">Add an address</a>`)
        }
      </section>
      <section aria-labelledby="requests-heading">
        <div class="section-heading"><h2 id="requests-heading">Interested renters</h2><span class="muted small">${mine.length ? plural(mine.length, "request", "requests") : ""}</span></div>
        ${
          mine.length
            ? `<ul class="requests" role="list">${people}</ul><p class="hint">Renters don't see your email address unless you write to them.</p>`
            : emptyState(
                "No requests for this unit yet",
                u.status === "active" ? "Renters who click “I'm interested” on this unit appear here with their name, email and note." : "This unit is inactive, so renters can't see it. Set it to active to start receiving requests.",
                u.status === "active" ? "" : `<a class="btn btn-quiet" href="/landlord/units/${encodeURIComponent(u.id)}/edit">Edit unit</a>`
              )
        }
      </section>`,
    };
  }

  const field = (id, label, control, hint = "") => `
    <div class="field" data-field="${id}">
      <label for="f-${id}">${label}</label>
      ${control}
      ${hint ? `<p class="hint" id="h-${id}">${hint}</p>` : ""}
      <p class="field-error" id="e-${id}"></p>
    </div>`;
  const input = (id, attrs, value) =>
    `<input id="f-${id}" name="${id}" ${attrs} value="${esc(value ?? "")}" aria-describedby="h-${id} e-${id}" />`;
  const select = (id, options, value) =>
    `<select id="f-${id}" name="${id}" aria-describedby="e-${id}">${options
      .map(([v, l]) => `<option value="${v}"${v === value ? " selected" : ""}>${esc(l)}</option>`)
      .join("")}</select>`;

  // ── Landlord: address search and a draggable pin on the unit form ────────────
  let unitLocation = null; // { address, lat, lng, state, anchor: [lng, lat] }
  let unitMap = null;
  let unitMarker = null;

  const setPinNote = (text) => {
    const el = document.getElementById("pin-note");
    if (el) el.textContent = text;
  };

  function mountUnitLocation(u) {
    unitLocation = u.lat != null ? { address: u.address, lat: u.lat, lng: u.lng, state: "Massachusetts", anchor: [u.lng, u.lat] } : null;
    unitMap = null;
    unitMarker = null;
    const input = document.getElementById("f-address");
    if (!input) return;
    attachPlaceField(input, {
      types: "address",
      onPick: (place) => {
        unitLocation = { address: place.label, lng: place.center[0], lat: place.center[1], state: "Massachusetts", anchor: place.center };
        const area = document.getElementById("f-area");
        if (area && !area.value.trim() && place.town) area.value = `${place.town}, MA`;
        showUnitPin(true);
      },
      onType: () => {
        unitLocation = null; // the text no longer matches a picked address
      },
      onUnavailable: () => setPinNote("Address suggestions aren't available right now. You can save the unit without a location."),
    });
    if (unitLocation) showUnitPin(false);
  }

  async function showUnitPin(justPicked) {
    const box = document.getElementById("unit-map");
    if (!box || !unitLocation) return;
    box.hidden = false;
    const at = [unitLocation.lng, unitLocation.lat];
    try {
      if (!unitMap || !document.body.contains(unitMap.getContainer())) {
        box.innerHTML = `<div class="loading" role="status"><span class="spinner" aria-hidden="true"></span>Loading map…</div>`;
        unitMap = await createMap(box, { center: at, zoom: 15 });
        box.querySelector(".loading")?.remove();
        unitMarker = new window.maplibregl.Marker({ draggable: true, color: "#1e3a6e" }).setLngLat(at).addTo(unitMap);
        unitMarker.on("dragend", () => {
          if (!unitLocation) return;
          const { lng, lat } = unitMarker.getLngLat();
          if (!inMA([lng, lat]) || km([lng, lat], unitLocation.anchor) > 1) {
            unitMarker.setLngLat([unitLocation.lng, unitLocation.lat]);
            setPinNote("Drag the pin only to fine-tune it, within 1 km of the address. For a different address, search again.");
            return;
          }
          unitLocation = { ...unitLocation, lng: Math.round(lng * 1e6) / 1e6, lat: Math.round(lat * 1e6) / 1e6 };
          setPinNote("Pin moved. Save to keep it.");
        });
      } else {
        unitMarker.setLngLat(at);
        unitMap.jumpTo({ center: at, zoom: 15 });
      }
      setPinNote(justPicked ? "Check the pin. Drag it if it isn't on the building." : "");
    } catch {
      box.hidden = true;
      setPinNote("The map isn't available right now. The address will still be saved.");
    }
  }

  function clearUnitLocation() {
    unitLocation = null;
    const input = document.getElementById("f-address");
    if (input) input.value = "";
    const box = document.getElementById("unit-map");
    if (box) box.hidden = true;
    setPinNote("Location removed. Save to apply.");
  }

  async function unitForm(id) {
    const blocked = gate("landlord");
    if (blocked !== undefined) return blocked;
    const isNew = !id;
    const u = isNew
      ? { name: "", area: "", monthly_rent: "", rooms_available: 1, move_in_date: "", description: "", status: "active" }
      : (await api(`/api/landlord/units/${encodeURIComponent(id)}`)).unit;
    const backHref = isNew ? "/landlord" : `/landlord/units/${encodeURIComponent(id)}`;
    return {
      title: isNew ? "Add a unit" : `Edit ${u.name}`,
      mount: () => mountUnitLocation(u),
      html: `
      <a class="back" href="${backHref}">${icon("left", 16)} ${isNew ? "Dashboard" : "Back to unit"}</a>
      <div class="heading">
        <h1 tabindex="-1">${isNew ? "Add a unit" : "Edit unit"}</h1>
        <p class="muted">${isNew ? "Renters see everything here except the status." : esc(u.name)}</p>
      </div>
      <form class="form" id="unit-form" novalidate data-unit-id="${esc(id || "")}">
        <fieldset>
          <legend>Listing details</legend>
          ${field("name", "Unit name", input("name", 'type="text" maxlength="80" required autocomplete="off"', u.name), "A short name renters will see, like “Sunny 3-bedroom near campus”. Don't use the street address.")}
          ${field("area", "General area", input("area", 'type="text" maxlength="80" required autocomplete="off"', u.area), "Neighborhood or city only, like “Waltham, MA”.")}
          <div class="field-row">
            ${field("monthly_rent", "Monthly rent per room ($)", input("monthly_rent", 'type="number" min="1" max="50000" step="1" required inputmode="numeric"', u.monthly_rent))}
            ${field("rooms_available", "Rooms available", input("rooms_available", 'type="number" min="1" max="20" step="1" required inputmode="numeric"', u.rooms_available))}
          </div>
          <div class="field-row">
            ${field("move_in_date", "Move-in date", input("move_in_date", 'type="date" required', u.move_in_date))}
            ${field("status", "Status", select("status", [["active", "Active: shown to renters"], ["inactive", "Inactive: hidden"]], u.status))}
          </div>
          ${field("description", "Short description (optional)", `<textarea id="f-description" name="description" maxlength="1000" rows="4" aria-describedby="h-description e-description">${esc(u.description)}</textarea>`, "Up to 1,000 characters. Leave out phone numbers and addresses.")}
          ${aiHelpOn() ? `<div class="ai-row"><button class="btn btn-small btn-quiet" type="button" data-action="ai-polish">Polish my description (AI)</button><button class="link-button small" type="button" id="undo-description" data-action="ai-undo-description" hidden>Undo</button><span class="hint">A free AI model rewrites it from the details above. Check it before saving.</span></div>` : ""}
        </fieldset>
        <fieldset>
          <legend>Location (optional)</legend>
          ${placeField({ id: "f-address", label: "Street address", placeholder: "14 Elm St, Waltham", value: u.address || "", hint: "Massachusetts only. Pick the address from the list, then drag the pin if it's off.", errorId: "e-address" })}
          <div class="mini-map" id="unit-map"${u.lat == null ? " hidden" : ""}></div>
          <p class="hint" id="pin-note" role="status"></p>
          <div class="field" role="radiogroup" aria-labelledby="precision-label">
            <span class="field-label" id="precision-label">What renters see</span>
            <label class="check"><input type="radio" name="precision" value="approximate"${u.location_precision !== "exact" ? " checked" : ""} /><span><strong>Approximate area</strong> (recommended): a circle about 500 m wide, no street address</span></label>
            <label class="check"><input type="radio" name="precision" value="exact"${u.location_precision === "exact" ? " checked" : ""} /><span><strong>Exact location</strong>: the pin and the street address</span></label>
          </div>
          <div class="actions"><button class="btn btn-small btn-quiet" type="button" data-action="clear-location">Remove location</button></div>
        </fieldset>
        <p class="form-error" id="form-error" role="alert"></p>
        <div class="actions">
          <button class="btn" type="submit">${isNew ? "Add unit" : "Save changes"}</button>
          <a class="btn btn-quiet" href="${backHref}">Cancel</a>
          ${isNew ? "" : `<button class="btn btn-danger" type="button" data-action="delete-unit" data-id="${esc(id)}">Delete unit</button>`}
        </div>
      </form>`,
    };
  }

  function formData(form, numeric) {
    const out = {};
    for (const [k, v] of new FormData(form).entries()) out[k] = numeric.includes(k) && v !== "" ? Number(v) : v;
    return out;
  }

  function showErrors(form, e) {
    form.querySelectorAll(".field-error").forEach((el) => (el.textContent = ""));
    form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
    const formError = form.querySelector("#form-error");
    const fieldEl = e.field && form.querySelector(`#e-${e.field}`);
    if (fieldEl) {
      fieldEl.textContent = e.message;
      const control = form.querySelector(`#f-${e.field}`);
      control.setAttribute("aria-invalid", "true");
      control.focus();
      formError.textContent = "";
    } else {
      formError.textContent = e.message;
    }
  }

  async function submitUnit(form) {
    const id = form.dataset.unitId;
    const body = formData(form, ["monthly_rent", "rooms_available"]);
    const precision = body.precision === "exact" ? "exact" : "approximate";
    delete body.precision;
    const addressText = (document.getElementById("f-address")?.value || "").trim();
    if (addressText && !unitLocation) {
      showErrors(form, { field: "address", message: "Pick the address from the list, or clear the field to save without a location." });
      return;
    }
    body.location = addressText && unitLocation ? { address: unitLocation.address, lat: unitLocation.lat, lng: unitLocation.lng, state: unitLocation.state, precision } : null;
    const btn = form.querySelector("[type=submit]");
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Saving…";
    try {
      const { unit } = await api(id ? `/api/landlord/units/${encodeURIComponent(id)}` : "/api/landlord/units", { method: id ? "PUT" : "POST", body });
      setFlash(id ? "Changes saved." : "Unit added. It's now on your dashboard.");
      navigate(`/landlord/units/${encodeURIComponent(unit.id)}`);
    } catch (e) {
      if (e.status === 401) return showView(errorView(e));
      showErrors(form, e);
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  async function deleteUnit(id) {
    if (!(await confirmDialog({ title: "Delete this unit?", text: "Its requests from renters are deleted too. This can't be undone.", confirmLabel: "Delete unit", danger: true }))) return;
    try {
      await api(`/api/landlord/units/${encodeURIComponent(id)}`, { method: "DELETE" });
      setFlash("Unit deleted.");
      navigate("/landlord");
    } catch (e) {
      showView(errorView(e));
    }
  }

  // ── Renter ───────────────────────────────────────────────────────────────────
  const CHOICES = {
    sleep_schedule: ["Sleep schedule", [["early", "Early bird"], ["flexible", "Flexible"], ["late", "Night owl"]]],
    cleanliness: ["Cleanliness", [["relaxed", "Relaxed"], ["average", "Average"], ["tidy", "Very tidy"]]],
    noise: ["Noise at home", [["quiet", "Quiet"], ["moderate", "Some noise is fine"], ["lively", "Lively"]]],
    guests: ["Guests over", [["rarely", "Rarely"], ["sometimes", "Sometimes"], ["often", "Often"]]],
    pets: ["Pets", [["no_pets", "No pets, please"], ["ok_with_pets", "OK with pets"], ["have_pets", "I have a pet"]]],
    smoking: ["Smoking", [["no_smoking", "No smoking"], ["outside_ok", "OK outside"], ["smoker", "I smoke"]]],
  };

  const CHORES = [["", "No preference"], ["rotating_schedule", "A chore schedule"], ["split_by_task", "Split by task"], ["as_needed", "As needed"]];

  let lastMatches = null;
  let lastRoommates = null;
  let matchSort = "best";

  function matchesHtml(data) {
    lastMatches = data;
    const editPrefs = `<a class="btn btn-quiet" href="/preferences?from=/rooms">Edit preferences</a>`;
    if (data.needsPreferences) return emptyState("Save your preferences first", "Fill in the questionnaire and save to see rooms that match.", `<a class="btn" href="/preferences?from=/rooms">Set my preferences</a><a class="btn btn-quiet" href="/listings">Browse all listings</a>`);
    if (data.demo) {
      // Demo mode: the same ranking over the demo listings, shown as the same cards as Listings and the assistant.
      if (!data.matches.length)
        return emptyState("No demo listings match your preferences", "Try a wider budget, a different area or another month.", `${editPrefs}<a class="btn btn-quiet" href="/listings">Browse all demo listings</a>`);
      const list = [...data.matches];
      if (matchSort === "rent") list.sort((a, b) => perPerson(a.unit) - perPerson(b.unit));
      else if (matchSort === "date") list.sort((a, b) => byDate(a.unit, b.unit));
      for (const k of [...chatCards.keys()]) if (k.startsWith("mmr:")) chatCards.delete(k);
      return `<ul class="res-grid" role="list">${list
        .map((m) => demoRoomCard({ ...m.unit, km: m.km }, { key: `mmr:${m.unit.id}`, pill: `<span class="pill pill-ok" title="Match score out of 100, worked out by coHabit">${m.score}% match</span>`, reasons: m.reasons }))
        .join("")}</ul>`;
    }
    if (!data.matches.length)
      return emptyState("No rooms match yet", "Try a wider budget, a different area or another month.", `${editPrefs}<a class="btn btn-quiet" href="/listings">Browse all listings</a>`);
    const list = [...data.matches];
    if (matchSort === "rent") list.sort((a, b) => byRent(a.unit, b.unit));
    else if (matchSort === "date") list.sort((a, b) => byDate(a.unit, b.unit));
    return `<ul class="grid" role="list">${list
      .map((m) =>
        listingCard(
          m.unit,
          `<span class="pill pill-ok" title="Match score out of 100">${m.score}% match</span>`
        ).replace("<hr />", `<ul class="reasons">${m.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul><hr />`)
      )
      .join("")}</ul>`;
  }

  // ── Preferences: the questionnaire (basics, lifestyle, roommate matching and sharing) ──
  // Its own page (/preferences), opened from Preferences on Roommates and Rooms, the account menu and the account page.
  // Saving changes what For you shows. The filters on Roommates are temporary and never change these answers.
  function prefsSummary(p) {
    const life = Object.entries(CHOICES)
      .map(([k, [label, opts]]) => {
        const answer = (opts.find((o) => o[0] === p[k]) || [])[1];
        return answer && `${label}: ${answer.toLowerCase()}`;
      })
      .filter(Boolean);
    return `
      <section class="summary" aria-labelledby="prefs-heading">
        <div class="heading-row">
          <div class="section-heading"><h2 id="prefs-heading">Your preferences</h2><span class="muted small">saved ${esc(fmtJoined(p.updated_at))}</span></div>
          <a class="btn btn-quiet" href="/preferences?from=/account">Edit preferences</a>
        </div>
        <dl class="tiles">
          ${tile("Budget", `${money(p.budget_min)} to ${money(p.budget_max)}`, "per month")}
          ${tile("Move-in", fmtDate(p.move_in_month))}
          ${tile("Area", esc(p.area))}
          ${tile("Rooms needed", p.rooms_needed)}
        </dl>
        <ul class="reasons" aria-label="How you like to live">
          ${life.map((l) => `<li>${esc(l)}</li>`).join("")}
          ${p.chores ? `<li>Chores: ${esc((CHORES.find((c) => c[0] === p.chores) || [])[1].toLowerCase())}</li>` : ""}
          <li>${p.roommate_visible ? `Roommate matching on${p.share_email ? ", email shared" : ""}${p.share_profile ? ", details shared" : ""}` : "Roommate matching off"}</li>
        </ul>
      </section>`;
  }

  // The old "My matches" page (/renter) and the parts of it that links point to: where each one is now.
  const RENTER_MOVED = { "#requests-heading": "/requests/people", "#contacted-heading": "/requests/rooms", "#matches-heading": "/rooms", "#prefs-heading": "/preferences", "#prefs-form": "/preferences", "#roommates-heading": "/roommates" };

  // Where Save and Cancel go back to: the page Preferences was opened from (only these pages).
  const PREFS_BACK = { "/roommates": "Roommates", "/roommates/for-you": "Roommates", "/roommates/explore": "Roommates", "/rooms": "Rooms", "/account": "your account", "/saved": "Saved" };
  const prefsBack = () => {
    const from = new URLSearchParams(location.search).get("from");
    return PREFS_BACK[from] ? from : "/roommates";
  };

  async function preferencesPage() {
    const blocked = gate("renter");
    if (blocked !== undefined) return blocked;
    const { preferences: p } = await api("/api/renter/preferences");
    const v = p || { budget_min: "", budget_max: "", move_in_month: "", area: "", rooms_needed: 1 };
    const back = prefsBack();
    const lifestyle = Object.entries(CHOICES)
      .map(([k, [label, opts]]) => field(k, label, select(k, (p ? [] : [["", "Choose…"]]).concat(opts), v[k] || "")))
      .join("");
    return rmPage({
      title: "Your preferences",
      active: "",
      body: `
        <a class="rm-back" href="${back}">${icon("left", 16)} Back to ${PREFS_BACK[back]}</a>
        <div class="rm-head">
          <div>
            <h1 class="rm-title rm-title-sm" tabindex="-1">Your <em>preferences.</em></h1>
            <p class="rm-sub">${p ? `Saved ${esc(fmtJoined(p.updated_at))}. ` : "Answer these once and we'll save them. "}They decide which people and rooms show under For you. Filters on Roommates are only for browsing and don't change them.</p>
          </div>
        </div>
        ${aiDescribeBox("ai-prefs", "Up to $1,200 from June near Moody Street, early bird, no pets", "questionnaire")}
        <form class="form rm-form" id="prefs-form" data-back="${back}" novalidate>
          <fieldset>
            <legend>The basics</legend>
            <div class="field-row">
              ${field("budget_min", "Budget from ($/month)", input("budget_min", 'type="number" min="0" max="50000" step="1" required inputmode="numeric"', v.budget_min))}
              ${field("budget_max", "Budget up to ($/month)", input("budget_max", 'type="number" min="1" max="50000" step="1" required inputmode="numeric"', v.budget_max))}
            </div>
            <div class="field-row">
              ${field("move_in_month", "Move-in month", input("move_in_month", 'type="month" required placeholder="2027-06"', v.move_in_month))}
              ${field("rooms_needed", "Rooms you need", input("rooms_needed", 'type="number" min="1" max="10" step="1" required inputmode="numeric"', v.rooms_needed), "More than 1 if you're moving with friends.")}
            </div>
            ${field("area", "Area", input("area", 'type="text" maxlength="80" required autocomplete="off"', v.area), "Neighborhood or city, like “Waltham”.")}
          </fieldset>
          <fieldset>
            <legend>How you like to live</legend>
            <p class="hint">Used for roommate matching. Room matches use the basics above.</p>
            <div class="field-grid">${lifestyle}${field("chores", "Chores (optional)", select("chores", CHORES, v.chores || ""))}</div>
          </fieldset>
          <fieldset id="roommate-matching">
            <legend>Roommate matching (optional)</legend>
            <label class="check"><input type="checkbox" id="f-roommate_visible" name="roommate_visible" ${p && p.roommate_visible ? "checked" : ""} />
              <span><strong>Show me to compatible renters.</strong> They see your first name, a compatibility score and what you have in common. Not your last name, and not answers you don't share.</span></label>
            <label class="check"><input type="checkbox" id="f-share_email" name="share_email" ${p && p.share_email ? "checked" : ""} ${p && p.roommate_visible ? "" : "disabled"} />
              <span><strong>Let my roommate matches see my email</strong> (${esc(me.user.email)}) so they can contact me.</span></label>
            <label class="check"><input type="checkbox" id="f-share_profile" name="share_profile" ${p && p.share_profile ? "checked" : ""} ${p && p.roommate_visible ? "" : "disabled"} />
              <span><strong>Share my details with my matches:</strong> budget range, move-in month, area and lifestyle answers. You'll see the same from matches who share theirs.</span></label>
            <p class="hint">Both are off unless you tick them. You can turn them off again at any time.</p>
          </fieldset>
          <p class="form-error" id="form-error" role="alert"></p>
          <div class="actions">
            <button class="btn" type="submit">${p ? "Save changes" : "Save and see matches"}</button>
            <a class="btn btn-quiet" href="${back}">Cancel</a>
          </div>
        </form>`,
    });
  }

  async function submitPrefs(form) {
    const body = formData(form, ["budget_min", "budget_max", "rooms_needed"]);
    body.roommate_visible = form.elements.roommate_visible.checked;
    body.share_email = body.roommate_visible && form.elements.share_email.checked;
    body.share_profile = body.roommate_visible && form.elements.share_profile.checked;
    const btn = form.querySelector("[type=submit]");
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Saving…";
    try {
      await api("/api/renter/preferences", { method: "PUT", body });
      setFlash("Preferences saved. Your matches are up to date.");
      navigate(PREFS_BACK[form.dataset.back] ? form.dataset.back : "/roommates");
    } catch (e) {
      if (e.status === 401) return showView(errorView(e));
      showErrors(form, e);
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  // ── Roommates, Rooms, Requests and Saved ("Gen Z mode", 2026-11-14) ─────────────────────────────────────────
  // These pages share one compact header (logo, Roommates / Rooms, messages, the account menu), a simple footer and
  // the home page's palette. Styles live under .rm-* in styles.css and apply while <body data-page="people"> is set.
  // What used to be the long "My matches" page (/renter) is split up, and its old addresses redirect (see route()):
  //   /roommates/for-you, /roommates/explore   possible roommates; For you = the renter's matches (the same results
  //                                            as before), Explore = profiles anyone may browse (Demo mode only so far)
  //   /rooms                                   rooms that match the saved preferences; Explore is the Listings page
  //   /requests/rooms, /requests/people        landlords contacted; roommate requests and messages
  //   /saved                                   saved rooms and people (the same list as the assistant's Saved)
  //   /preferences                             the questionnaire (above)
  const RM_ICONS = {
    chat: '<path d="M21 11.5a8.4 8.4 0 0 1-12.2 7.5L3 20.5l1.6-5.2A8.4 8.4 0 1 1 21 11.5Z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.6-3.9 3.7-6.5 7.5-6.5s6.9 2.6 7.5 6.5"/>',
    bookmark: '<path d="M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1Z"/>',
    sparkle: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9Z"/><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8Z"/>',
    filters: '<path d="M4 6.5h16M7 12h10M10 17.5h4"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    send: '<path d="M4.5 12h11"/><path d="M4 4.5l16 7.5-16 7.5 3-7.5Z"/>',
  };
  const rmIcon = (name, size = 20, filled = false) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="${filled ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${RM_ICONS[name]}</svg>`;
  const rmCurrent = (yes) => (yes ? ' aria-current="page"' : "");

  // The account menu: the same destinations as the top bar and the home page's menu, plus Saved, Requests and Demo
  // mode. Opened by the lime button; Escape or a click outside closes it (toggleHomeMenu).
  function rmMenu(active) {
    const u = me.user;
    const role = u && u.accountType;
    const link = (href, label, extra = "") => `<a class="rm-menu-item" href="${href}"${extra}>${label}</a>`;
    let items = "";
    if (role === "renter")
      items =
        link("/account", "Profile &amp; settings") +
        link("/preferences", "Preferences") +
        link("/saved", "Saved") +
        `<p class="rm-menu-label" id="rm-menu-req">Requests</p>
         <div class="rm-menu-sub" role="group" aria-labelledby="rm-menu-req">${link("/requests/rooms", "Rooms")}${link("/requests/people", `People<span class="rm-badge rm-badge-inline" data-rm-badge hidden></span>`)}</div>` +
        (active === "roommates" ? `<button class="rm-menu-item" type="button" data-action="vibe-open" aria-controls="vibe">Ask Vibe</button>` : link("/assistant", "Ask Vibe"));
    else if (role === "landlord") items = link("/landlord", "Dashboard") + link("/account", "Profile &amp; settings");
    else if (u) items = link("/welcome", "Get started") + link("/account", "Profile &amp; settings");
    else items = link("/signin", "Sign in") + link("/signup?as=renter", "Create an account", ' data-path="renter"');
    if (u && u.isAdmin) items += link("/admin", "Admin");
    return `
      <div class="rm-menu" id="rm-menu" hidden>
        ${u ? `<p class="rm-menu-who"><strong>${esc(u.name || "Your account")}</strong><span>${esc(u.email)}</span></p>` : ""}
        <nav aria-label="Account">${items}</nav>
        <div class="rm-menu-foot">
          ${cfg.demoData ? `<div class="rm-menu-demo">${demoSwitchHtml()}<span>${demoOn() ? "On: made-up people and rooms are shown." : "Try coHabit with made-up people and rooms."}</span></div>` : ""}
          <button class="rm-menu-item" type="button" data-action="survey-open" aria-haspopup="dialog">Quick check-in</button>
          <p class="rm-menu-legal"><a href="/terms">Terms</a> &amp; <a href="/privacy">Privacy</a></p>
          ${u ? `<button class="rm-menu-item rm-menu-out" type="button" data-action="sign-out">Sign out</button>` : ""}
        </div>
      </div>`;
  }

  // The header's two pills: renters and visitors browse Roommates and Rooms; landlords get their dashboard and
  // Listings; someone who hasn't picked an account type gets Get started and Listings (as the old top bar did).
  function rmSwitchLinks() {
    const role = me.user && me.user.accountType;
    if (role === "landlord") return [["/landlord", "Dashboard", "landlord"], ["/listings", "Listings", "rooms"]];
    if (me.user && !role) return [["/welcome", "Get started", "welcome"], ["/listings", "Listings", "rooms"]];
    return [["/roommates", "Roommates", "roommates"], [isRenter() ? "/rooms" : "/listings", "Rooms", "rooms"]];
  }

  function rmHeader(active) {
    const u = me.user;
    const renter = isRenter();
    const flag = demoOn() ? `<span class="rm-demo-flag" title="Demo mode is on: the people and rooms shown are made up">Demo</span>` : "";
    const messages = renter
      ? `<a class="rm-icon-btn" href="/requests/people" aria-label="Messages and roommate requests" title="Messages"${rmCurrent(active === "requests")}>${rmIcon("chat")}<span class="rm-badge" data-rm-badge aria-hidden="true" hidden></span></a>`
      : "";
    return `
      <header class="rm-top">
        <a class="rm-logo" href="/" aria-label="coHabit, home">co<span class="rm-logo-h" aria-hidden="true">H</span><span class="sr-only">H</span>abit</a>
        <nav class="rm-switch" aria-label="Browse">
          ${rmSwitchLinks().map(([href, label, key]) => `<a class="rm-switch-link" href="${href}"${rmCurrent(active === key)}>${label}</a>`).join("")}
        </nav>
        <div class="rm-actions">
          ${flag}${messages}
          <button class="rm-acct" type="button" data-action="home-menu" aria-expanded="false" aria-controls="rm-menu" aria-label="${u ? `Account menu for ${esc(u.name || u.email)}` : "Account menu"}" title="Account">${rmIcon("user", 21)}</button>
          ${rmMenu(active)}
        </div>
      </header>`;
  }

  // ── Gen Z frame for the remaining pages (2026-11-15) ──
  // Listings, landlord pages, account, welcome, admin, legal pages, sample pages and every message or error view get
  // the same header and a footer with the old footer's links. Their own markup stays; styles under .gz-main
  // (styles.css) restyle the shared pieces (headings, panels, cards, tables, forms, buttons) only inside this frame.
  function gzActive() {
    const p = location.pathname;
    if (p === "/listings") return "rooms";
    if (p.startsWith("/landlord")) return "landlord";
    if (p === "/welcome") return "welcome";
    return "";
  }
  const gzFooter = () => `
      <footer class="rm-foot">
        <span>coHabit · Rooms. Roommates. Your vibe.</span>
        <nav aria-label="Footer"><a href="/listings">Listings</a><a href="/sample">Sample dashboard</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav>
      </footer>`;
  const gzFrame = (html) => `<div class="rm-page gz-page">${rmHeader(gzActive())}<div class="rm-main gz-main">${html}</div>${gzFooter()}</div>`;

  const rmFooter = () => `
      <footer class="rm-foot">
        <span>coHabit · Rooms. Roommates. Your vibe.</span>
        <nav aria-label="Footer"><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav>
      </footer>`;

  // One frame for these pages. The shared top bar and footer are hidden while it shows.
  const rmPage = ({ title, active, body, mount, side = "", vibe = false, after = null }) => ({
    title,
    page: "people",
    vibe,
    after,
    html: `<div class="rm-page">${rmHeader(active)}<div class="rm-main">${body}</div>${rmFooter()}</div>${side}`,
    mount: () => {
      if (isRenter() && mount !== loadRequests) api("/api/roommates/requests").then((d) => setRmBadge(d.incoming.length)).catch(() => {});
      if (mount) mount();
    },
  });

  // New roommate requests: a number on the messages icon, in the menu and on the People tab of Requests.
  function setRmBadge(n) {
    document.querySelectorAll("[data-rm-badge]").forEach((el) => {
      el.hidden = !n;
      el.textContent = n ? String(n) : "";
    });
    const msg = document.querySelector(".rm-icon-btn");
    if (msg) msg.setAttribute("aria-label", n ? `Messages and roommate requests, ${plural(n, "new request", "new requests")}` : "Messages and roommate requests");
  }

  const rmDemoNote = (text) => `<p class="rm-demo-note" role="note"><span class="rm-demo-flag">Demo</span><span>${text} Turn Demo mode off in the account menu.</span></p>`;

  // ── Roommates: For you (the renter's matches) and Explore (profiles anyone may browse) ──
  const RM_FILTERS0 = { q: "", area: "", month: "", budget: "", level: "", sleep_schedule: "", cleanliness: "", noise: "", pets: "", smoking: "", only: "", sort: "best" };
  const rmFilters = { ...RM_FILTERS0 }; // temporary: kept while browsing, never saved
  let rmFiltersOpen = false;
  let rmView = null; // { tab, data, demo }

  // The lifestyle tag the server writes for each answer (src/roommates.js lifestyleTags), so a filter can match
  // people who share their details without seeing their raw answers.
  const LIFE_TAGS = {
    sleep_schedule: { early: "Early bird", flexible: "Flexible sleeper", late: "Night owl" },
    cleanliness: { relaxed: "Relaxed about tidiness", average: "Average tidiness", tidy: "Very tidy" },
    noise: { quiet: "Likes it quiet", moderate: "Some noise is fine", lively: "Likes a lively home" },
    pets: { no_pets: "No pets, please", ok_with_pets: "OK with pets", have_pets: "Has a pet" },
    smoking: { no_smoking: "No smoking", outside_ok: "Smoking outside is OK", smoker: "Smokes" },
  };
  const MONTH_NUM = Object.fromEntries(MONTHS.map((m, i) => [m, String(i + 1).padStart(2, "0")]));
  // What a card can say about a person: the made-up profiles' answers, or only what a real person chose to share.
  function rmFacts(c) {
    const a = c.answers;
    const d = c.details;
    const nums = d && d.budget ? (d.budget.match(/\$[\d,]+/g) || []).map((n) => Number(n.replace(/[$,]/g, ""))) : [];
    const [mon, year] = d && d.moveIn ? d.moveIn.split(" ") : [];
    return {
      areas: a && a.looking_in ? a.looking_in : d && d.area ? d.area.split(/,\s*/) : [],
      month: a ? a.move_in_month : MONTH_NUM[mon] && year ? `${year}-${MONTH_NUM[mon]}` : "",
      budgetMin: a ? a.budget_min || 0 : nums.length ? (/^Up to/.test(d.budget) ? 0 : nums[0]) : null,
      tags: d && d.lifestyle ? d.lifestyle : [],
    };
  }

  const rmPeople = () => (!rmView || !rmView.data ? [] : rmView.tab === "explore" ? rmView.data.people || [] : rmView.data.roommates || []);
  const rmFiltersActive = () => Object.keys(RM_FILTERS0).filter((k) => k !== "sort" && rmFilters[k] !== RM_FILTERS0[k]).length;

  function rmFiltered() {
    const f = rmFilters;
    const q = f.q.trim().toLowerCase();
    const list = rmPeople().filter((c) => {
      const x = rmFacts(c);
      const text = `${c.firstName} ${c.about || ""} ${c.intro || ""} ${(c.interests || []).join(" ")} ${x.areas.join(" ")} ${x.tags.join(" ")} ${(c.highlights || []).join(" ")}`.toLowerCase();
      return (
        (!q || text.includes(q)) &&
        (!f.area || x.areas.includes(f.area)) &&
        (!f.month || x.month === f.month) &&
        (!f.budget || (x.budgetMin != null && x.budgetMin <= Number(f.budget))) &&
        (!f.level || (c.program && levelOf(c.program) === f.level)) &&
        Object.keys(LIFE_TAGS).every((k) => !f[k] || (c.answers ? c.answers[k] === f[k] : x.tags.includes(LIFE_TAGS[k][f[k]]))) &&
        (!f.only || c.compatible === true || c.score != null)
      );
    });
    const byName = (a, b) => a.firstName.localeCompare(b.firstName);
    const order =
      f.sort === "name"
        ? byName
        : f.sort === "month"
          ? (a, b) => (rmFacts(a).month || "9999").localeCompare(rmFacts(b).month || "9999") || byName(a, b)
          : (a, b) => (b.score ?? -1) - (a.score ?? -1) || byName(a, b);
    return list.sort(order);
  }

  const rmTint = (name) => `rm-tint-${[...name].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 4}`;
  // Bookmark: saves through the same saved options as everywhere else. Made-up profiles by their demo id; real people
  // with personSave below (by their private handle).
  function rmSaveIcon(kind, id, firstName) {
    const name = esc(firstName);
    if (!me.user) return `<a class="rm-save" href="/signin?next=${encodeURIComponent(location.pathname)}" aria-label="Sign in to save ${name}" title="Sign in to save">${rmIcon("bookmark", 20)}</a>`;
    if (!isRenter()) return "";
    const savedId = savedIndex.get(`${kind}:${id}`);
    return `<button class="rm-save" type="button" data-action="demo-save" data-style="icon" data-kind="${kind}" data-target="${esc(id)}" data-name="${name}"${savedId ? ` data-saved="${esc(savedId)}"` : ""} aria-pressed="${!!savedId}" aria-label="Save ${name}" title="${savedId ? "Saved. Click to remove." : "Save. Nobody is told."}">${rmIcon("bookmark", 20, !!savedId)}</button>`;
  }

  // Saving a real person: the browser never has their id, so the save sends their private handle (made for this
  // renter only) and the server says which people are saved (c.savedId on their card). style "icon" is the card's
  // bookmark; otherwise a Save button (Details). Nobody is told.
  function personSave(c, key, style) {
    if (!isRenter() || c.demo || !c.handle) return "";
    const name = esc(c.firstName);
    const attrs = `type="button" data-action="person-save" data-key="${esc(key)}" data-style="${style}" aria-pressed="${!!c.savedId}"`;
    if (style === "icon")
      return `<button class="rm-save" ${attrs} aria-label="Save ${name}" title="${c.savedId ? "Saved. Click to remove." : "Save. Nobody is told."}">${rmIcon("bookmark", 20, !!c.savedId)}</button>`;
    return `<button class="btn btn-quiet" ${attrs} title="${c.savedId ? "Saved. Click to remove." : "A bookmark for you. Nobody is told."}">${c.savedId ? "Saved ✓" : "Save"}</button>`;
  }
  async function togglePersonSave(button) {
    const key = button.dataset.key;
    const c = chatCards.get(key);
    if (!c) return;
    button.disabled = true;
    const wasSaved = !!c.savedId;
    try {
      if (wasSaved) await api(`/api/assistant/saved/${encodeURIComponent(c.savedId)}`, { method: "DELETE" });
      const d = wasSaved ? null : await api("/api/assistant/saved", { method: "POST", body: { kind: "person", handle: c.handle } });
      c.savedId = wasSaved ? null : d.savedId || null;
      toast(wasSaved ? "Removed from saved." : "Saved. Find it under Saved in your account menu.");
    } catch (e) {
      button.disabled = false;
      if (e.status === 401) return showView(errorView(e));
      return toast(e.message);
    }
    // On Saved, a removed person leaves the list; Vibe's own cards are redrawn from the server.
    if (location.pathname === "/saved") {
      document.getElementById("details")?.close();
      return render(false);
    }
    const style = button.dataset.style;
    document.querySelectorAll(`[data-action="person-save"][data-key="${CSS.escape(key)}"]`).forEach((b) => (b.outerHTML = personSave(c, key, b.dataset.style)));
    document.querySelector(`[data-action="person-save"][data-key="${CSS.escape(key)}"][data-style="${style}"]`)?.focus();
    if (document.getElementById("chat-log")) reloadChat();
  }

  // The main button: Say hey (the same introduction and request as before), Respond, Message, or the status.
  function rmPrimary(c, key) {
    const r = c.request;
    if (!r)
      return `<button class="rm-hey" type="button" data-action="connect-open" data-key="${esc(key)}" aria-label="Say hey to ${esc(c.firstName)}${c.demo ? " (preview)" : ""}"><span>Say hey</span><span class="rm-hey-arrow">${rmIcon("arrow", 18)}</span></button>`;
    if (r.status === "pending" && r.direction === "in") return `<button class="rm-hey rm-hey-plain" type="button" data-action="person-details" data-key="${esc(key)}">Respond</button>`;
    if (r.status === "accepted") return `<button class="rm-hey rm-hey-plain" type="button" data-action="messages-open" data-id="${esc(r.id)}" data-name="${esc(c.firstName)}">Message</button>`;
    return `<span class="rm-status">${r.status === "pending" ? "Request sent" : "Declined"}</span>`;
  }

  // A card led by the person's initials: nobody on coHabit has a profile photo, real or made-up (made-up profiles are
  // labeled "Demo profile • Fictional details."). Only what's known is shown: area, budget and move-in when shared, a few
  // lifestyle tags (or what you have in common), and the score where matching worked one out. The rest is in the
  // profile (Details), opened from the picture or the name.
  function rmCard(c, key) {
    chatCards.set(key, c);
    const name = esc(c.firstName);
    const id = `rmn-${key.replace(/[^a-z0-9-]/gi, "")}`;
    const d = c.details;
    const photo = personPhoto(c, `rm-initials ${rmTint(c.firstName)}`);
    const pic = photo ? `<span class="rm-art has-photo">${photo}</span>` : `<span class="rm-initials ${rmTint(c.firstName)}">${esc(initials(c.firstName))}</span>`;
    const score = c.score != null ? `<span class="rm-score">${c.score}% match</span>` : c.compatible === false ? `<span class="rm-score is-off">Not a match</span>` : "";
    const terms = d ? [d.budget && d.budget.replace(/ a month$/, "/mo"), d.moveIn && `Move-in ${d.moveIn}`].filter(Boolean) : [];
    const tags = (d && d.lifestyle && d.lifestyle.length ? d.lifestyle : c.highlights || []).slice(0, 3);
    return `
      <li>
        <article class="rm-card" aria-labelledby="${id}">
          <div class="rm-pic">
            <button class="rm-pic-btn" type="button" data-action="person-details" data-key="${esc(key)}" tabindex="-1" aria-hidden="true">${pic}</button>
            ${score}
            ${c.demo ? `<span class="rm-chip rm-chip-dark" title="A made-up profile, not a real student">${DEMO_PERSON_LABEL}</span>` : c.sample ? `<span class="rm-chip" title="A fictional sample renter">Sample</span>` : ""}
          </div>
          <div class="rm-body">
            <h3 class="rm-name" id="${id}"><button class="rm-name-btn" type="button" data-action="person-details" data-key="${esc(key)}" aria-label="${name}: view profile">${name}</button></h3>
            ${d && d.area ? `<p class="rm-meta">${esc(d.area)}</p>` : ""}
            ${terms.length ? `<p class="rm-meta">${terms.map((m) => `<span>${esc(m)}</span>`).join("")}</p>` : ""}
            ${tags.length ? `<ul class="rm-tags" aria-label="${d && d.lifestyle && d.lifestyle.length ? "Lifestyle" : "What you have in common"}">${tags.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
            <div class="rm-row">${rmPrimary(c, key)}</div>
          </div>
          ${c.demo ? rmSaveIcon("person", c.id, c.firstName) : personSave(c, key, "icon")}
        </article>
      </li>`;
  }

  // Why a tab has no cards: each situation says what it is and what to do next.
  function rmEmpty() {
    const v = rmView;
    const d = v.data;
    const renter = isRenter();
    if (v.tab === "for-you") {
      if (!me.user)
        return emptyState("People picked for you", "Create a free renter account and answer a few questions to see roommates who fit how you live.", `<a class="btn" href="/signup?as=renter" data-path="renter">Create an account</a><a class="btn btn-quiet" href="/signin?next=/roommates/for-you">Sign in</a>`);
      if (!renter) return emptyState("For you is for renter accounts", "Roommate matching compares renters' answers. You can still browse Explore.", `<a class="btn btn-quiet" href="/roommates/explore">Go to Explore</a>`);
      if (d.needsPreferences) return emptyState("Save your preferences first", "Roommate matching uses your budget, move-in month, area and lifestyle answers.", `<a class="btn" href="/preferences?from=/roommates/for-you">Set my preferences</a>`);
      if (!d.optedIn)
        return emptyState("Roommate matching is off", "Turn on “Show me to compatible renters” in Preferences to see renters you'd get along with. You only see people who turned it on too.", `<a class="btn" href="/preferences?from=/roommates/for-you#roommate-matching">Turn it on in Preferences</a>`);
      if (!d.roommates.length)
        return d.demo
          ? emptyState("No compatible demo profiles", "None of the made-up people shares your area, timing and lifestyle closely enough. Explore shows them all, with why they don't match.", `<a class="btn btn-quiet" href="/roommates/explore">Explore all demo profiles</a>`)
          : emptyState("No compatible renters yet", "Nobody else who turned on roommate matching has your area and move-in month right now. Check back as more people join.", `<a class="btn btn-quiet" href="/preferences?from=/roommates/for-you">Review my preferences</a>`);
      return "";
    }
    if (!v.demo)
      return emptyState(
        "No public profiles yet",
        "coHabit doesn't publish renters' profiles. Real renters are only shown, under For you, to compatible renters who also turned on roommate matching. To see how browsing works, try Demo mode with made-up profiles.",
        `${cfg.demoData ? `<button class="btn" type="button" data-action="demo-switch">Try Demo mode</button>` : ""}${renter ? `<a class="btn btn-quiet" href="/roommates/for-you">See For you</a>` : !me.user ? `<a class="btn btn-quiet" href="/signup?as=renter" data-path="renter">Create an account</a>` : ""}`
      );
    if (!rmPeople().length) return emptyState("No demo profiles", "The made-up profiles aren't available right now.");
    return "";
  }

  function rmCountText(shown) {
    const v = rmView;
    const d = v.data;
    const all = rmPeople().length;
    const filtered = rmFiltersActive() ? ` · ${shown} shown with your filters <button class="rm-link" type="button" data-action="rm-filters-clear">Clear filters</button>` : "";
    if (v.tab === "explore") return `${d.shown || all} made-up profiles${d.compared ? ` · ${d.people.filter((p) => p.compatible).length} compatible with you` : ""} · ${d.hidden || 0} more chose not to be found${filtered}`;
    return `${d.demo ? `${plural(all, "made-up profile", "made-up profiles")} of ${d.total}` : plural(all, "person", "people")} ${all === 1 ? "matches" : "match"} your saved preferences${filtered}`;
  }

  function rmGridHtml() {
    for (const k of [...chatCards.keys()]) if (k.startsWith("rm:")) chatCards.delete(k);
    const empty = rmEmpty();
    if (empty) return empty;
    const people = rmPeople();
    const list = rmFiltered();
    if (!list.length)
      return emptyState("Nobody matches these filters", "Try another area or month, a higher budget, or fewer lifestyle filters.", `<button class="btn btn-quiet" type="button" data-action="rm-filters-clear">Clear filters</button>`);
    return `<ul class="rm-grid" role="list">${list.map((c) => rmCard(c, `rm:${people.indexOf(c)}`)).join("")}</ul>`;
  }

  // Redraws the cards and counts after a filter, a request or a save changes (the filter form stays as it is).
  function rmRefresh() {
    const grid = document.getElementById("rm-grid");
    if (!grid || !rmView) return;
    grid.innerHTML = rmGridHtml();
    const count = document.getElementById("rm-count");
    if (count) count.innerHTML = rmEmpty() ? "" : rmCountText(rmFiltered().length);
    const n = document.getElementById("rm-filter-count");
    if (n) n.textContent = rmFiltersActive() || "";
  }

  function rmFiltersHtml() {
    const f = rmFilters;
    const list = rmPeople();
    const facts = list.map(rmFacts);
    const areas = [...new Set(facts.flatMap((x) => x.areas))].sort((a, b) => a.localeCompare(b));
    const months = [...new Set(facts.map((x) => x.month).filter(Boolean))].sort();
    const scored = list.some((c) => c.score != null);
    const hidden = list.some((c) => !c.answers && !c.details);
    const life = (k, label, opts) => filterSelect(k, label, opts, f[k]);
    return `
      <form class="filters rm-filters" id="rm-filters" role="search" aria-label="Filter people" novalidate${rmFiltersOpen ? "" : " hidden"}>
        <label class="filter filter-wide"><span>Search</span><input type="search" name="q" value="${esc(f.q)}" placeholder="Name, area or interest" autocomplete="off" /></label>
        ${areas.length ? filterSelect("area", "Looking in", areas.map((a) => [a, a]), f.area) : ""}
        ${months.length ? filterSelect("month", "Move-in month", months.map((m) => [m, fmtDate(m)]), f.month) : ""}
        ${filterSelect("budget", "Budget up to", [800, 1000, 1200, 1500, 2000].map((n) => [String(n), `${money(n)}/mo`]), f.budget)}
        ${list.some((c) => c.program) ? filterSelect("level", "Program", LEVELS, f.level) : ""}
        ${life("sleep_schedule", "Sleep", CHOICES.sleep_schedule[1])}
        ${life("cleanliness", "Tidiness", CHOICES.cleanliness[1])}
        ${life("noise", "Noise", CHOICES.noise[1])}
        ${life("pets", "Pets", [["no_pets", "No pets, please"], ["ok_with_pets", "OK with pets"], ["have_pets", "Has a pet"]])}
        ${life("smoking", "Smoking", [["no_smoking", "No smoking"], ["outside_ok", "OK outside"], ["smoker", "Smokes"]])}
        ${rmView.tab === "explore" && rmView.data.compared ? `<label class="filter filter-check"><input type="checkbox" name="only" value="1"${f.only ? " checked" : ""} /><span>Only compatible with me</span></label>` : ""}
        <label class="filter"><span>Sort by</span><select name="sort">${scored ? opt("best", "Best match", f.sort) : ""}${opt("name", "Name", f.sort)}${opt("month", "Move-in month", f.sort)}</select></label>
        <p class="rm-filters-note">Filters are just for browsing: they don't change your saved preferences.${hidden ? " Area, month, budget and lifestyle filters only match people who share those details." : ""}</p>
        <div class="rm-filters-actions">
          <button class="rm-tool" type="button" data-action="rm-filters-clear">Clear filters</button>
          <button class="rm-tool rm-tool-dark" type="button" data-action="rm-filters" data-close="1">Done</button>
        </div>
      </form>`;
  }

  function readRmFilters(form) {
    for (const k of Object.keys(RM_FILTERS0)) {
      const el = form.elements[k];
      if (el) rmFilters[k] = el.type === "checkbox" ? (el.checked ? "1" : "") : el.value;
    }
    rmRefresh();
  }

  function toggleRmFilters(close) {
    const form = document.getElementById("rm-filters");
    const button = document.getElementById("rm-filters-btn");
    if (!form || !button) return;
    rmFiltersOpen = close ? false : !rmFiltersOpen;
    form.hidden = !rmFiltersOpen;
    button.setAttribute("aria-expanded", String(rmFiltersOpen));
    if (rmFiltersOpen) form.elements.q.focus();
    else button.focus();
  }

  function clearRmFilters() {
    Object.assign(rmFilters, RM_FILTERS0);
    const form = document.getElementById("rm-filters");
    if (form) {
      form.outerHTML = rmFiltersHtml();
      if (rmFiltersOpen) document.getElementById("rm-filters").elements.q.focus();
    }
    rmRefresh();
    if (!rmFiltersOpen) document.getElementById("rm-filters-btn")?.focus();
  }

  // After the saved preferences change (a confirmed "Save to my profile" card in Vibe), For you is fetched again and
  // redrawn in place: the filters, the panel and the scroll position stay. An older fetch never overwrites a newer one.
  let rmSeq = 0;
  async function rmReload() {
    if (!rmView || rmView.tab !== "for-you" || !isRenter() || !document.getElementById("rm-grid")) return;
    const seq = ++rmSeq;
    const listed = !rmEmpty();
    let data;
    try {
      data = await api("/api/renter/roommates");
    } catch {
      return;
    }
    if (seq !== rmSeq || !document.getElementById("rm-grid")) return;
    lastRoommates = rmView.data = data;
    rmView.demo = !!data.demo;
    if (listed !== !rmEmpty()) {
      // The tools above the cards change too, so the page is drawn again; focus stays in Vibe if it was there.
      if (document.getElementById("vibe")?.contains(document.activeElement) || document.activeElement === document.body) vibeFocusPending = true;
      return render(false);
    }
    rmRefresh();
  }

  async function roommatesPage(tabParam) {
    if (me.user && !me.user.accountType) {
      navigate("/welcome?next=" + encodeURIComponent(location.pathname), true);
      return null;
    }
    const renter = isRenter();
    const tab = tabParam || (renter ? "for-you" : "explore");
    const demo = demoOn();
    let data = null;
    rmSeq++;
    if (tab === "for-you" && renter) {
      [data] = await Promise.all([api("/api/renter/roommates"), loadSavedIndex()]);
      lastRoommates = data;
    } else if (tab === "explore" && demo) {
      [data] = await Promise.all([api("/api/demo/people"), loadSavedIndex()]);
    }
    rmView = { tab, data, demo: tab === "for-you" ? !!(data && data.demo) : demo };
    const showsList = !rmEmpty();
    const vibeOn = !(me.user && !renter); // renters, and visitors (who are asked to sign in)
    const self = tab === "explore" ? "/roommates/explore" : "/roommates/for-you";
    const demoText = "Explore sample profiles with fictional details. Messages and requests are previews.";
    return rmPage({
      title: "Roommates",
      active: "roommates",
      body: `
        <div class="rm-head">
          <h1 class="rm-title" tabindex="-1">Meet your <em>kind of people.</em></h1>
          ${vibeOn ? `<button class="rm-vibe" id="rm-vibe-btn" type="button" data-action="vibe-open" aria-expanded="${vibeOpen}" aria-controls="vibe" title="Chat with Vibe, coHabit's assistant">${rmIcon("sparkle", 18)}<span>Ask Vibe</span></button>` : ""}
        </div>
        <div class="rm-bar">
          <nav class="rm-tabs" aria-label="Roommate views">
            <a href="/roommates/for-you"${rmCurrent(tab === "for-you")}>For you</a>
            <a href="/roommates/explore"${rmCurrent(tab === "explore")}>Explore</a>
          </nav>
          <div class="rm-tools">
            ${showsList ? `<button class="rm-tool" type="button" id="rm-filters-btn" data-action="rm-filters" aria-expanded="${rmFiltersOpen}" aria-controls="rm-filters">${rmIcon("filters", 18)}<span>Filters</span><span class="rm-tool-count" id="rm-filter-count" aria-label="active filters">${rmFiltersActive() || ""}</span></button>` : ""}
            ${renter ? `<a class="rm-tool" href="/preferences?from=${self}">${rmIcon("sliders", 18)}<span>Preferences</span></a>` : ""}
          </div>
        </div>
        ${rmView.demo && showsList ? rmDemoNote(demoText) : ""}
        ${showsList ? rmFiltersHtml() : ""}
        <p class="rm-count" id="rm-count" role="status"></p>
        <div id="rm-grid">${rmGridHtml()}</div>`,
      mount: rmRefresh,
      vibe: vibeOn,
      side: vibeOn ? vibePanelHtml() : "",
      after: vibeOn ? vibeMount : null,
    });
  }

  // ── Rooms: For you (rooms that match the saved preferences); Explore is the Listings page for now ──
  async function roomsPage() {
    if (!me.user || me.user.accountType === "landlord") {
      navigate("/listings", true);
      return null;
    }
    const blocked = gate("renter");
    if (blocked !== undefined) return blocked;
    const [matches] = await Promise.all([api("/api/renter/matches"), loadMyInterests(), loadSavedIndex()]);
    const demo = !!matches.demo;
    const n = matches.matches.length;
    return rmPage({
      title: "Rooms for you",
      active: "rooms",
      body: `
        <div class="rm-head">
          <h1 class="rm-title" tabindex="-1">Rooms that <em>fit you.</em></h1>
        </div>
        <div class="rm-bar">
          <nav class="rm-tabs" aria-label="Room views">
            <a href="/rooms" aria-current="page">For you</a>
            <a href="/listings">Explore</a>
          </nav>
          <div class="rm-tools">
            ${n > 1 ? sortSelect("match-sort", matchSort, [["best", "Best match"], ["rent", demo ? "Lowest rent per person" : "Lowest rent"], ["date", "Soonest move-in"]]) : ""}
            <a class="rm-tool" href="/preferences?from=/rooms">${rmIcon("sliders", 18)}<span>Preferences</span></a>
          </div>
        </div>
        ${demo ? rmDemoNote("These are made-up demo listings matched to your real preferences with the same rules. “I'm interested” is a preview: nothing is sent.") : ""}
        <p class="rm-count" id="match-count" role="status">${matches.needsPreferences ? "" : demo ? `${n} of ${matches.total} demo listings match your preferences` : n ? `${plural(n, "room matches", "rooms match")} your preferences` : ""}</p>
        <div class="rm-rooms" id="matches">${matchesHtml(matches)}</div>`,
    });
  }

  // ── Requests: Rooms (landlords contacted) and People (roommate requests and messages) ──
  async function requestsPage(kind) {
    const blocked = gate("renter");
    if (blocked !== undefined) return blocked;
    const interests = kind === "rooms" ? await loadMyInterests() : null;
    const tabs = `
      <nav class="rm-tabs" aria-label="Request types">
        <a href="/requests/rooms"${rmCurrent(kind === "rooms")}>Rooms</a>
        <a href="/requests/people"${rmCurrent(kind === "people")}>People<span class="rm-badge rm-badge-inline" data-rm-badge aria-hidden="true" hidden></span></a>
      </nav>`;
    const note = demoOn() ? `<p class="rm-count">Demo mode is on, but requests are always real: demo previews are never sent, so they don't show here.</p>` : "";
    return rmPage({
      title: kind === "rooms" ? "Room requests" : "Roommate requests",
      active: "requests",
      body: `
        <div class="rm-head">
          <div>
            <h1 class="rm-title rm-title-sm" tabindex="-1">Your <em>requests.</em></h1>
            <p class="rm-sub">${kind === "rooms" ? "Landlords you told you're interested in a room. They reply by email." : "Roommate introductions you sent and received, and messages once you're connected."}</p>
          </div>
        </div>
        <div class="rm-bar">${tabs}</div>
        ${note}
        ${
          kind === "rooms"
            ? `<section class="rm-panel" aria-labelledby="contacted-heading"><h2 class="rm-h2" id="contacted-heading">Landlords you've contacted</h2><div id="contacted">${contactedHtml(interests)}</div></section>`
            : `<section class="rm-panel" aria-labelledby="requests-heading"><h2 class="rm-h2" id="requests-heading">Roommate requests <span class="count" id="req-count"></span></h2><div id="requests-body"><p class="small muted">Loading…</p></div></section>`
        }`,
      mount: kind === "people" ? loadRequests : null,
    });
  }

  // ── Saved: rooms and people the renter bookmarked (the same list as the assistant's Saved, for the current mode) ──
  async function savedPage() {
    const blocked = gate("renter");
    if (blocked !== undefined) return blocked;
    const [state] = await Promise.all([api("/api/assistant"), loadMyInterests(), loadSavedIndex()]);
    me.demo = !!state.demo;
    for (const k of [...chatCards.keys()]) if (k.startsWith("saved:")) chatCards.delete(k);
    return rmPage({
      title: "Saved",
      active: "",
      body: `
        <div class="rm-head">
          <div>
            <h1 class="rm-title rm-title-sm" tabindex="-1">Saved for <em>later.</em></h1>
            <p class="rm-sub">Rooms and people you bookmarked. Nobody is told.</p>
          </div>
        </div>
        ${state.demo ? rmDemoNote("Showing what you saved from made-up profiles and listings. Your real saved items come back when Demo mode is off.") : ""}
        ${
          state.saved.length
            ? `<ul class="side-cards rm-saved" role="list">${state.saved.map(savedCard).join("")}</ul>`
            : emptyState("Nothing saved yet", "Tap the bookmark on a roommate, or Save on a room, to keep it here.", `<a class="btn btn-quiet" href="/roommates">Browse roommates</a><a class="btn btn-quiet" href="/rooms">Rooms for you</a>`)
        }`,
    });
  }

  // ── Demo mode across the site: Listings, My matches, the assistant and the demo profile page ──
  // One switch. A renter's is saved on the server (the same setting the assistant uses), so every page agrees and
  // nothing else changes: chats, answers, preferences and real saved options stay as they are. Anyone else's lives
  // in this browser only. Demo data comes from /api/demo/*, never mixed into real listings or people.
  const DEMO_KEY = "cohabit.demo";
  function demoOn() {
    if (!cfg.demoData) return false;
    if (isRenter()) return !!me.demo;
    try {
      return localStorage.getItem(DEMO_KEY) === "1";
    } catch {
      return false;
    }
  }
  async function setDemo(on) {
    if (isRenter()) {
      const d = await api("/api/assistant/demo", { method: "POST", body: { on } });
      me.demo = d.demo;
      return d;
    }
    try {
      if (on) localStorage.setItem(DEMO_KEY, "1");
      else localStorage.removeItem(DEMO_KEY);
    } catch {}
    return { demo: on };
  }
  const demoSwitchHtml = () =>
    cfg.demoData
      ? `<button class="demo-switch" type="button" role="switch" data-action="demo-switch" aria-checked="${demoOn()}"><span class="demo-knob" aria-hidden="true"></span>Demo mode</button>`
      : "";
  async function switchDemo(button) {
    if (chatBusy) return toast("One sec: Vibe is still replying.");
    if (button) button.disabled = true;
    const on = !demoOn();
    try {
      await setDemo(on);
      toast(on ? "Demo mode on: made-up listings and people." : "Demo mode off: real listings and people again.");
      const fromMenu = !!(button && button.closest(".rm-menu"));
      await render(false);
      if (fromMenu) document.querySelector(".rm-acct")?.focus();
    } catch (e) {
      if (button) button.disabled = false;
      if (e.status === 401) return showView(errorView(e));
      toast(e.message);
    }
  }
  const demoBannerHtml = (what) =>
    `<div class="demo-banner" role="note"><strong>Demo mode.</strong> ${what} None of it is real: requests are previews (“Demo only, nothing sent”) and nobody is notified.${isRenter() ? " Save works and keeps demo cards apart from real ones." : ""} <button class="link-button" type="button" data-action="demo-switch">Turn off</button></div>`;

  // Save buttons for demo cards, the same on every page. Which demo cards are saved comes from the server.
  let savedIndex = new Map(); // "room:demo-12" -> saved option id
  async function loadSavedIndex() {
    if (!isRenter()) return (savedIndex = new Map());
    try {
      const { saved } = await api("/api/assistant/saved");
      savedIndex = new Map(saved.map((s) => [`${s.kind}:${s.targetId}`, s.id]));
    } catch {
      savedIndex = new Map();
    }
  }
  function demoSaveButton(kind, id) {
    if (!isRenter()) return "";
    const savedId = savedIndex.get(`${kind}:${id}`);
    return savedId
      ? `<button class="btn btn-small btn-quiet" type="button" data-action="demo-save" data-kind="${kind}" data-target="${esc(id)}" data-saved="${esc(savedId)}" aria-pressed="true">Saved ✓</button>`
      : `<button class="btn btn-small btn-quiet" type="button" data-action="demo-save" data-kind="${kind}" data-target="${esc(id)}" aria-pressed="false" title="A bookmark for you. Nobody is told.">Save</button>`;
  }
  async function toggleDemoSave(button) {
    const { kind, target, saved } = button.dataset;
    button.disabled = true;
    try {
      if (saved) await api(`/api/assistant/saved/${encodeURIComponent(saved)}`, { method: "DELETE" });
      else await api("/api/assistant/saved", { method: "POST", body: kind === "room" ? { kind, unitId: target } : { kind, demoId: target } });
      toast(saved ? "Removed from saved." : "Saved. Find it under Saved in your account menu while Demo mode is on.");
    } catch (e) {
      button.disabled = false;
      if (e.status === 401) return showView(errorView(e));
      return toast(e.message);
    }
    await loadSavedIndex();
    const host = button.closest("article, .details-body");
    const style = button.dataset.style;
    document
      .querySelectorAll(`[data-action="demo-save"][data-target="${CSS.escape(target)}"]`)
      .forEach((b) => (b.outerHTML = b.dataset.style === "icon" ? rmSaveIcon(kind, target, b.dataset.name) : b.dataset.style === "vibe" ? vibeDemoSave(kind, target, b.dataset.name) : demoSaveButton(kind, target)));
    host?.querySelector(`[data-action="demo-save"]${style ? `[data-style="${style}"]` : ":not([data-style])"}`)?.focus();
    if (document.getElementById("chat-log")) reloadChat();
  }

  // A demo room as a card: the same card in Listings and My matches (the assistant adds its own reasons).
  const shareLine = (u) =>
    u.rent_basis === "unit" && (u.bedrooms || 1) > 1
      ? `${money(u.monthly_rent)}/mo whole place (${money(Math.round(u.monthly_rent / u.bedrooms))} each for ${u.bedrooms})`
      : priceLine(u);
  function demoRoomCard(u, { key, pill = "", reasons = [] }) {
    chatCards.set(key, { unit: u, km: u.km, fits: reasons, misses: [] });
    return `
      <li>
        <article class="res-card is-demo" id="listing-${esc(u.id)}" tabindex="-1" aria-label="${esc(u.name)}, demo listing">
          ${roomPicture(u)}
          <div class="res-body">
            <div class="res-card-top">${pill}${demoListingTag}</div>
            <h3 class="mini-title">${esc(u.name)}</h3>
            <p class="small muted">${esc(u.area)} · about ${u.km} km from Brandeis</p>
            <p class="mini-stats">${shareLine(u)} · from ${fmtDate(u.move_in_date)}</p>
            <p class="small muted">${esc(u.kind)} · ${esc(u.lease.label)} · ${u.furnished ? "Furnished" : "Unfurnished"}</p>
            ${reasons.length ? `<ul class="fit-list" aria-label="Why it fits">${reasons.slice(0, 2).map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
            <div class="mini-actions">
              <button class="btn btn-small" type="button" data-action="chat-details" data-key="${esc(key)}">Details</button>
              ${demoSaveButton("room", u.id)}
              ${key.startsWith("lst:") ? `<button class="btn btn-small btn-quiet" type="button" data-action="demo-on-map" data-id="${esc(u.id)}">On map</button>` : ""}
            </div>
          </div>
        </article>
      </li>`;
  }

  // ── Listings in Demo mode: all 100 demo listings, with filters and counts ──
  const HOOD_NAMES = ["near Brandeis", "Warrendale", "Moody Street", "South Side", "Downtown", "The Highlands", "Prospect Hill", "Lakeview"];
  const KINDS = ["Private room", "Shared room", "Studio", "Whole apartment", "Sublet", "Lease takeover", "Replacing a roommate"];
  const LEASES = [["short", "Up to 6 months"], ["academic", "7 to 10 months"], ["year", "A year or more"]];
  const leaseBucket = (m) => (m <= 6 ? "short" : m <= 10 ? "academic" : "year");
  const perPerson = (u) => (u.rent_basis === "unit" ? Math.round(u.monthly_rent / Math.max(1, u.bedrooms || 1)) : u.monthly_rent);
  const monthsApart = (ymd, ym) => (Number(ymd.slice(0, 4)) - Number(ym.slice(0, 4))) * 12 + Number(ymd.slice(5, 7)) - Number(ym.slice(5, 7));
  const DEMO_FILTERS0 = { q: "", hood: "", kind: "", maxRent: "", month: "", lease: "", furnished: "", rooms: "", sort: "date" };
  const demoFilters = { ...DEMO_FILTERS0 }; // kept while moving between pages
  let demoListingsData = [];
  let listingDemo = false;

  function filteredDemoListings() {
    const f = demoFilters;
    const q = f.q.trim().toLowerCase();
    const list = demoListingsData.filter(
      (u) =>
        (!q || `${u.name} ${u.area} ${u.kind} ${u.description}`.toLowerCase().includes(q)) &&
        (!f.hood || u.area === `Waltham, MA (${f.hood})`) &&
        (!f.kind || u.kind === f.kind) &&
        (!f.maxRent || perPerson(u) <= Number(f.maxRent)) &&
        // The same window the matching uses: available in that month or the month before.
        (!f.month || [0, -1].includes(monthsApart(u.move_in_date, f.month))) &&
        (!f.lease || leaseBucket(u.lease.months) === f.lease) &&
        (!f.furnished || String(u.furnished) === f.furnished) &&
        (!f.rooms || u.rooms_available >= Number(f.rooms))
    );
    const order = f.sort === "rent" ? (a, b) => perPerson(a) - perPerson(b) || a.id.localeCompare(b.id) : f.sort === "near" ? (a, b) => a.km - b.km : (a, b) => a.move_in_date.localeCompare(b.move_in_date) || a.id.localeCompare(b.id);
    return list.sort(order);
  }
  const demoFiltersActive = () => Object.keys(DEMO_FILTERS0).some((k) => k !== "sort" && demoFilters[k] !== DEMO_FILTERS0[k]);

  const demoListingCount = (n) =>
    `Showing ${n} of ${demoListingsData.length} demo listings${demoFiltersActive() ? ` <button class="link-button" type="button" data-action="demo-filters-clear">Clear filters</button>` : ""}`;
  function demoListingsGrid() {
    const list = filteredDemoListings();
    const count = document.getElementById("listing-count");
    if (count) count.innerHTML = demoListingCount(list.length);
    if (mapOpen) drawListingMarkers(list);
    if (!list.length)
      return emptyState("No demo listings match these filters", "Try a higher rent, another neighborhood or month, or clear the filters.", `<button class="btn btn-quiet" type="button" data-action="demo-filters-clear">Clear filters</button>`);
    return `<ul class="res-grid" role="list">${list.map((u) => demoRoomCard(u, { key: `lst:${u.id}` })).join("")}</ul>`;
  }

  const opt = (value, label, current) => `<option value="${esc(value)}"${String(current) === String(value) ? " selected" : ""}>${esc(label)}</option>`;
  const filterSelect = (name, label, options, current) =>
    `<label class="filter"><span>${label}</span><select name="${name}">${opt("", "Any", current)}${options.map(([v, l]) => opt(v, l, current)).join("")}</select></label>`;

  async function demoListingsPage() {
    const [d] = await Promise.all([api("/api/demo/listings"), loadSavedIndex(), loadMyInterests()]);
    demoListingsData = d.listings;
    listingDemo = true;
    mapOpen = false;
    const f = demoFilters;
    return {
      title: "Listings",
      mount: () => {
        document.getElementById("listing-count").innerHTML = demoListingCount(filteredDemoListings().length);
        openListingMap();
      },
      html: `
      <div class="heading-row">
        <div class="heading">
          <h1 tabindex="-1">Listings</h1>
          <p class="muted">${plural(d.total, "made-up room listing", "made-up room listings")} in Waltham, for trying coHabit.</p>
        </div>
        ${demoSwitchHtml()}
      </div>
      ${demoBannerHtml(`These ${d.total} listings, their photos and map spots are made up. Photos are illustrative stock photos of similar rooms.`)}
      ${aiDescribeBox("ai-listings", "Furnished room near campus under $1,100 from August", "filters")}
      <form class="filters" id="demo-filters" role="search" aria-label="Filter demo listings" novalidate>
        <label class="filter filter-wide"><span>Search</span><input type="search" name="q" value="${esc(f.q)}" placeholder="Porch, furnished, near campus…" autocomplete="off" /></label>
        ${filterSelect("hood", "Neighborhood", HOOD_NAMES.map((h) => [h, h]), f.hood)}
        ${filterSelect("kind", "Type", KINDS.map((k) => [k, k]), f.kind)}
        <label class="filter"><span>Rent per person up to</span><input type="number" name="maxRent" min="0" step="50" inputmode="numeric" value="${esc(f.maxRent)}" placeholder="Any" /></label>
        <label class="filter"><span>Move-in month</span><input type="month" name="month" value="${esc(f.month)}" /></label>
        ${filterSelect("lease", "Lease", LEASES, f.lease)}
        ${filterSelect("furnished", "Furnishing", [["true", "Furnished"], ["false", "Unfurnished"]], f.furnished)}
        ${filterSelect("rooms", "Rooms free", [["2", "2 or more"], ["3", "3 or more"]], f.rooms)}
        <label class="filter"><span>Sort by</span><select name="sort">${opt("date", "Soonest move-in", f.sort)}${opt("rent", "Lowest rent per person", f.sort)}${opt("near", "Nearest to Brandeis", f.sort)}</select></label>
      </form>
      <p class="small muted">Rent per person splits a whole place across its bedrooms. Move-in month shows listings free that month or a month earlier, as matching does.</p>
      <p class="muted small" id="listing-count" role="status"></p>
      <div class="map-panel" id="listing-map" role="region" aria-label="Map of demo listings (made-up spots)"><div class="map-canvas" id="listing-map-canvas"></div></div>
      <p class="small muted">Dashed pins are made-up spots, shown as approximate areas about 500 m wide.</p>
      <div id="listing-grid">${demoListingsGrid()}</div>`,
    };
  }

  function readDemoFilters(form) {
    for (const k of Object.keys(DEMO_FILTERS0)) if (form.elements[k]) demoFilters[k] = form.elements[k].value;
    const grid = document.getElementById("listing-grid");
    if (grid) grid.innerHTML = demoListingsGrid();
  }

  function showOnListingMap(id) {
    const marker = mapMarkers.find((m) => m.getElement().dataset.id === id);
    const panel = document.getElementById("listing-map");
    if (!marker || !listingMap || !panel) return toast("The map isn't available right now.");
    panel.scrollIntoView({ behavior: "smooth", block: "center" });
    listingMap.easeTo({ center: marker.getLngLat(), zoom: Math.max(listingMap.getZoom(), 14), duration: 400 });
    mapMarkers.forEach((m) => m.getPopup() && m.getPopup().isOpen() && m.togglePopup());
    marker.togglePopup();
  }

  // Program levels of the made-up profiles, for the Program filter on Roommates.
  const LEVELS = [["senior", "Seniors"], ["masters", "Master's students"], ["phd", "PhD students"], ["mba", "MBA students"]];
  const levelOf = (program) => (/^MBA|MBA student/.test(program) ? "mba" : /PhD/.test(program) ? "phd" : /master's/i.test(program) ? "masters" : "senior");

  // Admin: Demo mode status and removing bookmarks to demo cards.
  function adminDemoHtml(d) {
    return `
      <section class="summary" aria-labelledby="demo-admin-heading">
        <div class="heading-row"><div class="section-heading"><h2 id="demo-admin-heading">Demo mode</h2><span class="muted small">${d.on ? "On" : "Off (DEMO_DATA=off)"}</span></div>
          <button class="btn btn-quiet" type="button" data-action="demo-cleanup"${d.savedDemoCards ? "" : " disabled"}>Remove saved demo cards</button></div>
        <dl class="tiles">
          ${tile("Demo listings", d.counts.listings, "in code, never in the database")}
          ${tile("Demo profiles", d.counts.people, `${d.counts.shown} shown, ${d.counts.people - d.counts.shown} hidden by choice`)}
          ${tile("Saved demo cards", d.savedDemoCards, "renters' bookmarks to demo ids")}
          ${tile("Renters with Demo mode on", d.rentersWithDemoOn)}
        </dl>
        <p class="hint">Demo data is never counted in the numbers above this section. Removing saved demo cards deletes only bookmarks that point at demo ids; real saved options, listings and accounts aren't touched.</p>
      </section>`;
  }
  async function cleanupDemo() {
    const ok = await confirmDialog({ title: "Remove saved demo cards?", text: "This deletes every renter's bookmarks to demo listings and profiles. Real saved options aren't touched. It can't be undone.", confirmLabel: "Remove", danger: true });
    if (!ok) return;
    try {
      const d = await api("/api/admin/demo/cleanup", { method: "POST", body: { confirm: "REMOVE" } });
      toast(`Removed ${plural(d.removed, "saved demo card", "saved demo cards")}.`);
      render(false);
    } catch (e) {
      toast(e.message);
    }
  }

  // ── AI help on OpenRouter's free models (src/ai/features.js) ──
  // Buttons only show while the admin has switched helpers on (cfg.aiHelpers). The AI only fills in or drafts:
  // nothing is saved or sent until the person does it, and every result can be edited.
  const aiHelpOn = () => !!cfg.aiHelpers && !!me.user;
  async function aiHelp(body, button) {
    const label = button ? button.textContent : "";
    if (button) {
      button.disabled = true;
      button.textContent = "Working… (up to a minute)";
    }
    try {
      return await api("/api/ai/help", { method: "POST", body });
    } catch (e) {
      if (e.status === 401) showView(errorView(e));
      else toast(e.message);
      if (e.code === "ai_unavailable") cfg.aiHelpers = false;
      return null;
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = label;
      }
    }
  }
  const aiDescribeBox = (id, placeholder, note) =>
    aiHelpOn()
      ? `<form class="ai-describe" id="${id}" novalidate>
          <label class="small" for="${id}-text"><strong>Describe what you want</strong> <span class="muted">· AI fills in the ${note}; check them before you use them</span></label>
          <div class="ai-describe-row"><input id="${id}-text" name="text" type="text" maxlength="300" placeholder="${esc(placeholder)}" autocomplete="off" /><button class="btn btn-small" type="submit">Fill in</button></div>
          <p class="hint">Written by a free AI model. Don't include names, phone numbers or addresses.</p>
        </form>`
      : "";

  // My matches: a sentence -> questionnaire values (checked like the form). Nothing is saved until Save.
  async function describePreferences(form) {
    const text = form.elements.text.value.trim();
    if (!text) return;
    const d = await aiHelp({ task: "preferences", text }, form.querySelector("[type=submit]"));
    if (!d) return;
    const prefs = document.getElementById("prefs-form");
    if (!prefs) return;
    const filled = [];
    for (const [k, v] of Object.entries(d.fields)) {
      const el = prefs.elements[k];
      if (!el) continue;
      el.value = v;
      el.classList.add("ai-filled");
      filled.push(k);
    }
    toast(filled.length ? "Filled in from your sentence. Check the answers, then Save." : "Nothing to fill in from that.");
  }

  // Demo listings: a sentence -> filters (only listed values are kept).
  async function describeListings(form) {
    const text = form.elements.text.value.trim();
    if (!text) return;
    const d = await aiHelp({ task: "listing_filters", text }, form.querySelector("[type=submit]"));
    const filters = document.getElementById("demo-filters");
    if (!d || !filters) return;
    for (const k of Object.keys(DEMO_FILTERS0)) if (k !== "sort" && k !== "q" && filters.elements[k]) filters.elements[k].value = d.filters[k] ?? "";
    readDemoFilters(filters);
    toast("Filters set from your sentence. Change any of them below.");
  }

  // Connect: a draft introduction from what the two have in common (the name is filled in by coHabit).
  async function draftIntro(button) {
    const dialog = document.getElementById("connect");
    const c = chatCards.get(dialog.dataset.key);
    if (!c) return;
    const shared = (c.fits || c.highlights || []).filter((f) => !/^Both looking in|^Moving within|^Budgets overlap/.test(f)).slice(0, 6);
    const d = await aiHelp({ task: "intro", firstName: c.firstName, shared }, button);
    if (d) {
      const box = document.getElementById("connect-intro");
      box.value = d.text;
      box.focus();
      toast("Draft written by a free AI model. Edit it before you send.");
    }
  }

  // Landlords: a clearer description from the unit's own facts; Undo puts the previous text back.
  let undoDescription = null;
  async function polishDescription(button) {
    const form = document.getElementById("unit-form");
    if (!form) return;
    const body = { task: "unit_description", ...Object.fromEntries(["name", "area", "monthly_rent", "rooms_available", "move_in_date", "description"].map((k) => [k, form.elements[k].value])) };
    const d = await aiHelp(body, button);
    if (!d) return;
    const box = form.elements.description;
    undoDescription = box.value;
    box.value = d.text;
    const undo = document.getElementById("undo-description");
    if (undo) undo.hidden = false;
    toast("Rewritten by a free AI model. Check it, then save.");
  }

  // Admin: switches, today's free requests, models and the model check.
  function aiAdminHtml(ai) {
    const or = ai.openRouter && ai.openRouter.ok ? ai.openRouter : null;
    const free = or && or.freeToday && or.freeToday.limit != null ? `${or.freeToday.used ?? "?"} of ${or.freeToday.limit}` : "Unknown";
    const sw = (which, on, label) =>
      `<button class="btn btn-small ${on ? "" : "btn-quiet"}" type="button" data-action="ai-switch" data-which="${which}" data-on="${!on}" aria-pressed="${on}">${label}: ${on ? "On" : "Off"}</button>`;
    const check = ai.lastCheck;
    const checkRows = check
      ? check.results
          .map(
            (r) =>
              `<tr><td>${esc(r.model)}</td><td data-label="Worked">${r.ok ? "Yes" : "No"}</td><td data-label="Tool call">${r.toolCall ? "Correct" : r.ok ? "No" : "-"}</td><td data-label="Time">${r.seconds}s</td><td data-label="Problem">${esc(r.problem || "")}${r.detail ? `<br /><span class="small muted">${esc(r.detail)}</span>` : ""}</td></tr>`
          )
          .join("")
      : "";
    const models = (list) => list.map((m) => `<code>${esc(m)}</code>`).join(" → ");
    return `
      <section class="summary" aria-labelledby="ai-heading">
        <div class="heading-row">
          <div class="section-heading"><h2 id="ai-heading">AI (OpenRouter, free models only)</h2><span class="muted small">${ai.pausedUntil ? `Paused until ${esc(ai.pausedUntil.slice(11, 16))} UTC: free limit reached` : ai.switches.chat || ai.switches.helpers ? "On" : "Off: renters get the guided chat"}</span></div>
          <div class="actions">${sw("chat", ai.switches.chat, "Assistant chat")}${sw("helpers", ai.switches.helpers, "Helpers")}${ai.pausedUntil ? `<button class="btn btn-small btn-quiet" type="button" data-action="ai-resume">Resume now</button>` : ""}</div>
        </div>
        <dl class="tiles">
          ${tile("Free requests today (OpenRouter)", free, or ? `whole account; resets 00:00 UTC${or.freeToday.limit === 50 ? " · 1,000 a day after $10 of credits" : ""}` : "couldn't read the counter")}
          ${tile("coHabit's requests today", `${ai.requestsToday.chat + ai.requestsToday.helper + ai.requestsToday.admin}`, `chat ${ai.requestsToday.chat}/${ai.budget.chat} · helpers ${ai.requestsToday.helper}/${ai.budget.helper} · admin ${ai.requestsToday.admin}/${ai.budget.admin}`)}
          ${tile("AI chat replies today", ai.today ? ai.today.replies : 0, `${ai.limits.perUserDaily} per renter a day`)}
          ${tile("Cost", "$0", or ? (or.creditLimit == null ? "no credit limit on the key: set one in OpenRouter" : `key credit limit $${or.creditLimit}`) : "free models only")}
        </dl>
        <p class="small">Chat: ${models(ai.models.chat)}<br />Helpers: ${models(ai.models.helper)}<br />Summaries: ${models(ai.models.summary)}${ai.lastModel ? `<br />Last chat reply by <code>${esc(ai.lastModel)}</code>` : ""}</p>
        <div class="heading-row"><h3 class="details-h">Model check${check ? ` <span class="muted small">${esc(fmtJoined(check.at))}</span>` : ""}</h3><button class="btn btn-small btn-quiet" type="button" data-action="ai-check">Check models (one free request each)</button></div>
        ${check ? `<table class="tenants"><thead><tr><th scope="col">Model</th><th scope="col">Worked</th><th scope="col">Tool call</th><th scope="col">Time</th><th scope="col">Problem</th></tr></thead><tbody>${checkRows}</tbody></table>${check.skipped ? `<p class="small muted">${plural(check.skipped, "model", "models")} skipped: today's admin share is used up.</p>` : ""}` : `<p class="small muted">Not checked yet. It sends one short test to each model above and says whether it works with your key and settings.</p>`}
        <p class="hint">Only free models are ever called. Change them with the Worker variables AI_MODELS_CHAT, AI_MODELS_HELPER and AI_MODELS_SUMMARY (comma-separated); anything that isn't free is ignored.</p>
      </section>`;
  }
  async function aiAdminAction(action, button) {
    button.disabled = true;
    const label = button.textContent;
    if (action === "ai-check") button.textContent = "Checking…";
    try {
      if (action === "ai-switch") await api("/api/admin/ai", { method: "POST", body: { [button.dataset.which]: button.dataset.on === "true" } });
      else if (action === "ai-resume") await api("/api/admin/ai", { method: "POST", body: { resume: true } });
      else if (action === "ai-check") await api("/api/admin/ai/check", { method: "POST", body: {} });
      await loadConfig();
      render(false);
    } catch (e) {
      toast(e.message);
      button.disabled = false;
      button.textContent = label;
    }
  }
  async function findThemes(button) {
    const box = document.getElementById("ai-themes");
    const label = button.textContent;
    button.disabled = true;
    button.textContent = "Reading comments…";
    try {
      const d = await api("/api/admin/ai/themes", { method: "POST", body: {} });
      box.innerHTML = `<h3 class="details-h">Themes in ${plural(d.comments, "comment", "comments")} <span class="muted small">grouped by a free AI model; counts are approximate</span></h3>
        <ul class="themes">${d.themes.map((t) => `<li><strong>${esc(t.title)}</strong> <span class="count">${t.count}</span><br /><span class="small">${esc(t.summary)}</span></li>`).join("")}</ul>`;
    } catch (e) {
      box.innerHTML = `<p class="small muted">${esc(e.message)}</p>`;
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  }

  // ── Vibe, the assistant (the panel on the Roommates page is under "Vibe" below) ──
  // Picks come from /api/assistant, worked out by code from the renter's answers every time they change. The chat
  // asks the questions. Nothing is saved to the profile or sent to anyone until the renter clicks Confirm.
  const GOALS = ["A room", "A roommate", "Both"];
  const BASIC_REASONS = {
    user_limit: "You've used today's AI replies, so Vibe is in guided mode until tomorrow (UTC). Your answers are kept.",
    site_limit: "Vibe's AI has hit today's limit for coHabit, so Vibe is in guided mode until tomorrow (UTC). Your answers are kept.",
    unavailable: "Vibe's AI didn't answer this time, so Vibe is in guided mode. It tries the AI again with your next message.",
    busy: "Vibe's AI is busy right now, so Vibe is in guided mode. It tries the AI again with your next message.",
  };
  const STRICT_FIELDS = ["budget_max", "move_in_month", "areas", "max_distance_km"];
  let chat = null; // what /api/assistant returned: messages, memory, results, saved, mode…
  let chatBusy = false; // a message is on its way
  let chatSeq = 0; // goes up with every request that changes answers or results; an older reply never overwrites newer ones
  const chatCards = new Map(); // key -> card, for the details box

  // Server text -> safe HTML: paragraphs, with "- " lines as a list.
  function richText(text) {
    const blocks = [];
    let list = null;
    for (const line of String(text).split("\n")) {
      const t = line.trim();
      if (!t) {
        list = null;
      } else if (/^[-•] /.test(t)) {
        if (!list) blocks.push((list = []));
        list.push(t.slice(2));
      } else {
        list = null;
        blocks.push(t);
      }
    }
    return blocks.map((b) => (Array.isArray(b) ? `<ul>${b.map((li) => `<li>${esc(li)}</li>`).join("")}</ul>` : `<p>${esc(b)}</p>`)).join("");
  }

  const fitLists = (c, fitsLabel = "Why it fits") =>
    (c.fits.length ? `<ul class="fit-list" aria-label="${fitsLabel}">${c.fits.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : "") +
    (c.misses.length ? `<ul class="miss-list" aria-label="What doesn't fit">${c.misses.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : "");

  const unsaveButton = (id) => `<button class="btn btn-small btn-quiet" type="button" data-action="chat-unsave" data-id="${esc(id)}" aria-pressed="true">Saved ✓</button>`;

  // A saved option (in "Saved"), shown compactly.
  function savedCard(s) {
    const key = `saved:${s.id}`;
    chatCards.set(key, s);
    if (!s.available) {
      return `<li class="mini-card is-gone"><p class="small muted">${s.kind === "room" ? "This room is no longer listed." : "This person is no longer looking for roommates."}</p>${unsaveButton(s.savedId)}</li>`;
    }
    if (s.kind === "person") {
      // A person shows their initials and opens the same Details as everywhere else (a real person's comes with their
      // private handle, so Say hey works from here too).
      return `
        <li class="mini-card${s.demo ? " is-demo" : ""}">
          <div class="mini-top">${s.demo ? personAvatar(s, { small: true }) : `<span class="avatar-pic avatar-sm" aria-hidden="true">${esc(initials(s.firstName))}</span>`}<span class="name">${esc(s.firstName)}</span>${s.demo ? demoPersonTag : ""}${s.sample ? `<span class="tag">Sample</span>` : ""}${requestBadge(s.request)}</div>
          <div class="mini-actions">${s.demo || s.handle ? `<button class="btn btn-small btn-quiet" type="button" data-action="person-details" data-key="${esc(key)}">Details</button>` : ""}${unsaveButton(s.savedId)}</div>
        </li>`;
    }
    const u = s.unit;
    return `
      <li class="mini-card${u.demo ? " is-demo" : ""}">
        <div class="mini-top"><h3 class="mini-title">${esc(u.name)}</h3>${u.demo ? demoListingTag : ""}${u.sample ? `<span class="tag">Sample</span>` : ""}${myInterests.has(u.id) ? `<span class="badge-status">Request sent</span>` : ""}</div>
        <p class="small muted">${u.demo ? shareLine(u) : `${money(u.monthly_rent)}/mo`} · ${esc(u.area)}</p>
        <div class="mini-actions"><button class="btn btn-small btn-quiet" type="button" data-action="chat-details" data-key="${esc(key)}">Details</button>${unsaveButton(s.savedId)}</div>
      </li>`;
  }

  // Pictures: a listing's own photo when it has one (with its license), otherwise a drawing made here.
  // Demo pictures are labeled. Nothing is loaded from elsewhere for the drawings.
  const ART = {
    house: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    bed: '<path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
    people: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    building: '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>',
    studio: '<path d="M3 21V8l9-5 9 5v13"/><rect x="8" y="12" width="8" height="9"/>',
  };
  const ART_FOR = { Studio: "studio", "Private room": "bed", "Shared room": "people", "Whole apartment": "building", Sublet: "calendar", "Lease takeover": "key", "Replacing a roommate": "people" };
  // Pictures of people. Nobody on coHabit has a profile photo: real renters and the made-up demo profiles both get
  // their initials, never an AI-generated or stock photo of a person (the demo portraits were taken off on 2026-11-16).
  // personPhoto only draws a photo that has a src, which no record has today; if one couldn't load, its box would turn
  // into the initials (the error listener at the end).
  function personPhoto(c, fallbackClass) {
    const p = c.photo;
    if (!p || !p.src) return "";
    return `<img class="person-photo" src="${esc(p.src)}" alt="${esc(p.alt)}" loading="lazy" decoding="async" data-initials="${esc(initials(c.firstName))}" data-pic-fallback="${esc(fallbackClass)}" />`;
  }
  const personAvatar = (c, { small = false } = {}) => {
    const size = small ? " avatar-sm" : "";
    const photo = personPhoto(c, `avatar-pic${size}${c.demo ? " is-demo" : ""}`);
    return photo
      ? `<span class="avatar-pic has-photo${size}" title="Profile photo">${photo}</span>`
      : `<span class="avatar-pic${size}${c.demo ? " is-demo" : ""}" aria-hidden="true">${esc(initials(c.firstName))}</span>`;
  };

  // Demo listings: an illustrative stock photo (never the place itself), labeled on the picture. If it can't load,
  // the drawing below shows instead.
  const demoPhotoUrl = (p, w) => `${p.src}?auto=format&fit=crop&w=${w}&h=${Math.round((w * 2) / 3)}&q=70`;
  function roomPicture(u, { large = false } = {}) {
    if (u.demo && u.photo && u.photo.src) {
      const w = large ? 960 : 480;
      return `<div class="card-pic has-photo"><img src="${esc(demoPhotoUrl(u.photo, w))}" srcset="${esc(demoPhotoUrl(u.photo, w))} 1x, ${esc(demoPhotoUrl(u.photo, w * 2))} 2x" alt="${esc(u.photo.alt)}, not this listing" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-fallback="${esc(u.kind || "Room")}" /><span class="pic-label">Illustrative demo photo</span></div>`;
    }
    if (u.photo && u.photo.url && u.photo.license)
      return `<div class="card-pic"><img src="${esc(u.photo.url)}" alt="Photo of ${esc(u.name)}" loading="lazy" /><span class="pic-label">${esc(u.photo.license)}</span></div>`;
    return `<div class="card-pic is-art${u.demo ? " is-demo" : ""}"><svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ART[ART_FOR[u.kind] || "house"]}</svg><span class="pic-label">${u.demo ? `${esc(u.kind || "Room")} · demo picture` : "No photo yet"}</span></div>`;
  }
  // Demo labels, in the owner's wording (2026-11-16).
  const DEMO_PERSON_LABEL = "Demo profile • Fictional details.";
  const DEMO_LISTING_LABEL = "Demo listing • Not currently available.";
  const demoPersonTag = `<span class="tag tag-demo" title="Made up for Demo mode">${DEMO_PERSON_LABEL}</span>`;
  const demoListingTag = `<span class="tag tag-demo" title="Made up for Demo mode">${DEMO_LISTING_LABEL}</span>`;
  const sampleTagSmall = `<span class="tag" title="Fictional listing for demonstration">Sample</span>`;
  const priceLine = (u) => `${money(u.monthly_rent)}/mo${u.rent_basis === "unit" ? " whole place" : ""}`;
  const rentLine = (u) => (u.rent_basis === "unit" ? `${money(u.monthly_rent)}/mo for the whole place · ${plural(u.bedrooms || u.rooms_available, "bedroom", "bedrooms")}` : `${money(u.monthly_rent)}/mo${u.demo ? " per room" : ""} · ${plural(u.rooms_available, "room", "rooms")}`);
  const demoFacts = (u) =>
    u.demo
      ? `<dl class="facts-grid">${[
          ["Rent", u.rent_basis === "unit" ? `${money(u.monthly_rent)} a month for the whole place, split by whoever moves in` : `${money(u.monthly_rent)} a month per ${u.kind === "Shared room" ? "bed" : "room"}`],
          ["Lease", u.lease && u.lease.label],
          ["Utilities", u.utilities],
          ["Furnishing", u.furnished === true ? "Furnished" : u.furnished === false ? "Unfurnished" : ""],
          ["Laundry", u.laundry],
          ["Getting around", u.transit],
        ]
          .filter(([, v]) => v)
          .map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`)
          .join("")}</dl>`
      : "";
  const photoCredit = (u) =>
    u.demo && u.photo && u.photo.src
      ? `<p class="small muted pic-credit">Illustrative demo photo by <a href="${esc(u.photo.creditUrl)}" target="_blank" rel="noopener">${esc(u.photo.credit)}</a> on <a href="${esc(u.photo.sourceUrl)}" target="_blank" rel="noopener">${esc(u.photo.source)}</a> (<a href="${esc(u.photo.licenseUrl)}" target="_blank" rel="noopener">${esc(u.photo.license)}</a>). It shows a similar kind of room, not this listing.</p>`
      : "";
  const matchPill = (m, person) => (m === "exact" ? `<span class="pill pill-ok">${person ? "Strong match" : "Matches everything"}</span>` : `<span class="pill pill-warn">Partial match</span>`);
  // ── People: request status, used by Vibe's picks, Roommates and Details ──
  const REQUEST_BADGE = {
    "out:pending": "Request sent",
    "in:pending": "Wants to connect",
    "out:accepted": "Connected",
    "in:accepted": "Connected",
    "out:declined": "Declined",
    "in:declined": "You declined",
    "out:withdrawn": "Cancelled",
    "in:withdrawn": "Cancelled",
  };
  const requestBadge = (r) => (r && REQUEST_BADGE[`${r.direction}:${r.status}`] ? `<span class="badge-status">${REQUEST_BADGE[`${r.direction}:${r.status}`]}</span>` : "");

  // ── Vibe: the assistant as a panel on the Roommates page ("Gen Z mode", 2026-11-14) ─────────────────────────
  // "Ask Vibe" opens the chat in a panel: beside the cards on laptops (they reflow to fit), full screen on phones.
  // It's the same chat as before: the same server, AI and guided fallback, history, limits, Demo mode and
  // confirmation cards. Closing only hides it, so the cards, filters and scroll position stay, and reopening picks
  // the conversation up again. The old address, /assistant, opens it too (see vibeEntry).
  // What the chat learns is the chat's own search (Vibe's picks). The saved preferences, which For you uses, change
  // only when the renter confirms a "Save to my profile" card; For you is then fetched again and redrawn in place.
  let vibeOpen = false;
  let vibeFocusPending = false; // move focus into the panel once the page is drawn (opened from /assistant)
  let vibeDraft = ""; // unsent text, kept when the page is drawn again (a tab switch, Demo mode)
  let vibePending = null; // the message on its way, drawn again if the page is redrawn meanwhile
  let vibeError = null; // { text, message }: a message that didn't go through, with a Try again button
  let vibeLoadError = false;
  let vibeSheet = ""; // "answers" | "info": the drawer above the message box
  let vibeMore = false; // picks: all of them instead of the top three
  let vibePageY = null; // phones: where the page was scrolled to under the full-screen panel
  let vibeChipFocus = false; // an answer chip was used, so focus goes to the next question's answers
  let vibeStatusShown = "";
  let interestsLoaded = false;
  const VIBE_PICKS = 3;
  // What roommate matching needs (src/assistant/memory.js, mergedPreferences): budget, move-in month, area, rooms
  // and six lifestyle answers. The server lists which are still missing, so the progress shown is exact.
  const ROOMMATE_ANSWERS = 10;
  const VIBE_GREETING = "Hey, I'm Vibe! I'll help you find a room, a roommate, or both, one quick question at a time.";
  const vibeWide = () => window.matchMedia("(min-width: 1024px)").matches;

  // ── Answers: the chat's search criteria, changed from "Your answers" or a suggestion (no AI call) ──
  const findFact = (field) => chat.memory.find((f) => f.field === field);
  const CHIP_TEXT = {
    looking_for: (v) => ({ room: "Looking for a room", roommates: "Looking for a roommate", both: "Room + roommate" })[v],
    budget_max: (v) => `Up to ${money(v)}/mo`,
    budget_min: (v) => `From ${money(v)}/mo`,
    move_in_month: (v) => `Move-in ${fmtDate(v)}`,
    areas: (v) => v.join(", "),
    max_distance_km: (v) => `≤ ${v} km from campus`,
    rooms_needed: (v) => plural(v, "room", "rooms"),
    lease_months: (v) => `${v}-month lease`,
    chores: (v) => (CHORES.find((c) => c[0] === v) || [, v])[1],
    wishes: (v) => v.join(", "),
  };
  const chipText = (f) => (CHIP_TEXT[f.field] ? CHIP_TEXT[f.field](f.raw) : CHOICES[f.field] ? (CHOICES[f.field][1].find((o) => o[0] === f.raw) || [, f.value])[1] : f.value);

  const RELAX_FIELD = { budget: "budget_max", month: "move_in_month", area: "areas", distance: "max_distance_km", rooms: "rooms_needed" };

  // No room fits every must-have: which ones block, and what changing each would bring back.
  function noRoomsHtml(rooms) {
    const musts = rooms.mustHaves.map(findFact).filter(Boolean);
    const relax = rooms.ifRelaxed
      .map((o) => {
        const field = RELAX_FIELD[o.condition];
        const fact = findFact(field);
        const mode = fact && fact.mustHave ? "flexible" : "edit";
        return `<button class="chip" type="button" data-action="res-relax" data-field="${field}" data-mode="${mode}"${chatBusy ? " disabled" : ""}>${esc(o.change)} <span class="muted">(+${o.extraRooms})</span></button>`;
      })
      .join("");
    return `
      <div class="vibe-none">
        <p class="vibe-none-title">No rooms match all your must-haves</p>
        ${musts.length ? `<p>Your must-haves: ${musts.map((f) => `<strong>${esc(chipText(f))}</strong>`).join(", ")}. Vibe won't loosen these unless you do.</p>` : ""}
        ${relax ? `<p>Changing one would help:</p><div class="quick vibe-chips">${relax}</div>` : `<p>Nothing comes close yet. New rooms get listed all the time, so check back, or <a href="/listings">browse all listings</a>.</p>`}
        ${rooms.samplesHidden ? `<p class="small">${plural(rooms.samplesHidden, "sample (fictional) listing", "sample (fictional) listings")} would fit. Say “show sample listings” to include ${rooms.samplesHidden === 1 ? "it" : "them"}.</p>` : ""}
      </div>`;
  }

  const NUMBER_FIELDS = {
    budget_max: { min: 1, max: 50000, step: 50 },
    budget_min: { min: 0, max: 50000, step: 50 },
    max_distance_km: { min: 0.5, max: 50, step: 0.5 },
    rooms_needed: { min: 1, max: 10, step: 1 },
    lease_months: { min: 1, max: 24, step: 1 },
  };
  const CHOICE_FIELDS = {
    looking_for: [["room", "A room"], ["roommates", "A roommate"], ["both", "Both"]],
    chores: CHORES.filter((c) => c[0]),
    ...Object.fromEntries(Object.entries(CHOICES).map(([k, [, opts]]) => [k, opts])),
  };

  function openPrefEditor(field) {
    const f = findFact(field);
    const dialog = document.getElementById("pref-editor");
    if (!f || !dialog) return;
    if (chatBusy) return toast("One sec: Vibe is still replying.");
    let control;
    if (NUMBER_FIELDS[field]) {
      const n = NUMBER_FIELDS[field];
      control = `<input id="pref-value" type="number" min="${n.min}" max="${n.max}" step="${n.step}" inputmode="decimal" value="${esc(f.raw)}" />`;
    } else if (field === "move_in_month") control = `<input id="pref-value" type="month" value="${esc(f.raw)}" />`;
    else if (CHOICE_FIELDS[field]) control = `<select id="pref-value">${CHOICE_FIELDS[field].map(([v, l]) => `<option value="${esc(v)}"${v === f.raw ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    else control = `<input id="pref-value" type="text" maxlength="200" value="${esc(Array.isArray(f.raw) ? f.raw.join(", ") : f.raw)}" /><p class="hint">Separate several with commas.</p>`;
    document.getElementById("pref-title").textContent = f.label;
    document.getElementById("pref-control").innerHTML = `<label class="sr-only" for="pref-value">${esc(f.label)}</label>${control}`;
    const strict = STRICT_FIELDS.includes(field);
    document.getElementById("pref-must-row").hidden = !strict;
    document.getElementById("pref-must").checked = !!f.mustHave;
    document.getElementById("pref-error").textContent = "";
    dialog.dataset.field = field;
    rememberReturn();
    dialog.showModal();
    document.getElementById("pref-value").focus();
  }

  // A change made outside the chat. If something newer happened meanwhile, the latest state is fetched instead.
  function applyChatUpdate(d, seq) {
    if (seq !== chatSeq) return reloadChat();
    if (d.memory) chat.memory = d.memory;
    if (d.results) chat.results = d.results;
    if (d.event) chat.messages.push(d.event);
    refreshChat({ scroll: false });
  }

  async function changeAnswer(body) {
    if (chatBusy) return toast("One sec: Vibe is still replying.");
    const seq = ++chatSeq;
    const d = await chatRequest("/api/assistant/memory", { method: "POST", body });
    if (d) applyChatUpdate(d, seq);
  }

  async function savePref(forget) {
    const dialog = document.getElementById("pref-editor");
    const field = dialog.dataset.field;
    const errorEl = document.getElementById("pref-error");
    const body = { field };
    if (forget) body.forget = true;
    else {
      const el = document.getElementById("pref-value");
      const raw = el.value.trim();
      body.value = NUMBER_FIELDS[field] ? Number(raw) : field === "areas" || field === "wishes" ? raw.split(",").map((s) => s.trim()).filter(Boolean) : raw;
      if (STRICT_FIELDS.includes(field)) body.mustHave = document.getElementById("pref-must").checked;
    }
    if (chatBusy) return (errorEl.textContent = "One sec: Vibe is still replying.");
    const seq = ++chatSeq;
    try {
      const d = await api("/api/assistant/memory", { method: "POST", body });
      dialog.close();
      applyChatUpdate(d, seq);
    } catch (e) {
      if (e.status === 401) return showView(errorView(e));
      errorEl.textContent = e.message;
    }
  }

  async function relaxResult(button) {
    const { field, mode } = button.dataset;
    if (mode === "edit") return openPrefEditor(field);
    if (chatBusy) return;
    button.disabled = true;
    const seq = ++chatSeq;
    try {
      applyChatUpdate(await api("/api/assistant/memory", { method: "POST", body: { field, mustHave: false } }), seq);
    } catch (e) {
      button.disabled = false;
      toast(e.message);
    }
  }

  // ── Confirmation cards: "Save to my profile", roommate matching, contacting a landlord ──
  function actionCard(a) {
    const pending = a.status === "pending";
    const status =
      a.status === "done"
        ? `<p class="saved small">${a.kind === "save_profile" ? "Saved to your profile. For you uses these now." : "Request sent to the landlord."}</p>`
        : a.status === "dismissed"
          ? `<p class="small muted">Not done. Nothing was changed or sent.</p>`
          : "";
    const off = chatBusy ? " disabled" : "";
    const buttons = (confirmLabel) => `
      <p class="field-error" role="alert"></p>
      <div class="actions">
        <button class="btn btn-small" type="button" data-action="chat-confirm" data-id="${esc(a.id)}"${off}>${confirmLabel}</button>
        <button class="btn btn-small btn-quiet" type="button" data-action="chat-dismiss" data-id="${esc(a.id)}"${off}>Not now</button>
      </div>`;
    if (a.kind === "save_profile") {
      const rows = a.changes
        .map((ch) => `<tr><th scope="row">${esc(ch.label)}</th><td>${ch.from ? `<span class="was">${esc(ch.from)}</span> → ` : ""}${esc(ch.to)}</td></tr>`)
        .join("");
      return `
        <div class="action-card" data-card="${esc(a.id)}">
          <p class="action-title">${a.roommateOptIn ? "Turn on roommate matching?" : "Save these answers to your profile?"}</p>
          ${a.roommateOptIn ? `<p class="small">Renters who also turned it on will see your first name, a compatibility score and what you have in common. You can turn it off any time.</p>` : `<p class="small">Your saved preferences power For you. Nothing changes until you confirm.</p>`}
          <table class="changes"><tbody>${rows}</tbody></table>
          ${pending ? `${a.roommateOptIn ? `<label class="check small"><input type="checkbox" name="share_email" /><span>Also let my roommate matches see my email (${esc(me.user.email)})</span></label><label class="check small"><input type="checkbox" name="share_profile" /><span>Also share my budget, area, move-in month and lifestyle answers with matches who share theirs</span></label>` : ""}${buttons(a.roommateOptIn ? "Turn on and save" : "Save to my profile")}` : status}
        </div>`;
    }
    return `
      <div class="action-card" data-card="${esc(a.id)}">
        <p class="action-title">Tell the landlord of “${esc(a.unitName)}” you're interested?</p>
        ${
          pending
            ? `<label class="small" for="note-${esc(a.id)}">Your note (you can edit it)</label>
               <textarea id="note-${esc(a.id)}" name="note" maxlength="500" rows="3">${esc(a.note)}</textarea>
               <p class="hint">The landlord will see your name, your email (${esc(me.user.email)}) and this note. No phone numbers. A suggestion from coHabit isn't an approval: the landlord decides.</p>
               ${buttons("Send request")}`
            : `${a.note ? `<p class="small desc">“${esc(a.note)}”</p>` : ""}${status}`
        }
      </div>`;
  }

  // ── The conversation ──
  // One status line while Vibe is guided for a reason (an AI limit, or the AI didn't answer), instead of a note on
  // every reply. It goes away when AI replies are back.
  const vibeStatus = () =>
    chat && chat.mode !== "ai" && BASIC_REASONS[chat.basicReason]
      ? `<p class="vibe-status"><span class="vibe-status-dot" aria-hidden="true"></span><span>${esc(BASIC_REASONS[chat.basicReason])}</span></p>`
      : "";

  // How far the roommate questions are: only while some are missing, counted from what the server says is missing.
  function vibeProgress() {
    const r = chat.results;
    const p = r && (r.goal === "roommates" || r.goal === "both") ? r.people : null;
    if (!p || !Array.isArray(p.missing) || !p.missing.length || p.missing.length > ROOMMATE_ANSWERS) return "";
    const done = ROOMMATE_ANSWERS - p.missing.length;
    return `
      <div class="vibe-progress">
        <label for="vibe-meter">Vibe check: ${done} of ${ROOMMATE_ANSWERS} answers for roommate matching</label>
        <progress id="vibe-meter" max="${ROOMMATE_ANSWERS}" value="${done}">${done} of ${ROOMMATE_ANSWERS}</progress>
      </div>`;
  }

  const vibeChips = (options) =>
    `<div class="quick vibe-chips" role="group" aria-label="Answers">${options.map((q) => `<button class="chip" type="button" data-action="chat-say" data-text="${esc(q)}">${esc(q)}</button>`).join("")}</div>`;

  const vibeSaveBtn = (attrs, saved, name) =>
    `<button class="vibe-save" type="button" ${attrs} aria-pressed="${saved}" aria-label="Save ${esc(name)}" title="${saved ? "Saved. Click to remove." : "Save. Nobody is told."}"${chatBusy ? " disabled" : ""}>${rmIcon("bookmark", 18, saved)}</button>`;
  function vibeDemoSave(kind, id, name) {
    if (!isRenter()) return "";
    const savedId = savedIndex.get(`${kind}:${id}`);
    return vibeSaveBtn(`data-action="demo-save" data-style="vibe" data-kind="${kind}" data-target="${esc(id)}" data-name="${esc(name)}"${savedId ? ` data-saved="${esc(savedId)}"` : ""}`, !!savedId, name);
  }
  const realSave = (c, attrs, name) => (c.savedId ? vibeSaveBtn(`data-action="chat-unsave" data-id="${esc(c.savedId)}"`, true, name) : vibeSaveBtn(`data-action="res-save" ${attrs}`, false, name));

  // A person among Vibe's picks: the same card data as For you (score, what you have in common, request status).
  function vibePersonCard(c) {
    const key = `vibe:${c.ref}`;
    chatCards.set(key, c);
    const name = esc(c.firstName);
    const photo = personPhoto(c, `vibe-pic ${rmTint(c.firstName)}`);
    const pic = photo ? `<span class="vibe-pic has-photo">${photo}</span>` : `<span class="vibe-pic ${rmTint(c.firstName)}">${esc(initials(c.firstName))}</span>`;
    const why = (c.highlights && c.highlights.length ? c.highlights : c.fits || []).slice(0, 2);
    const meta = [c.score != null ? `${c.score}% match` : "", c.details && c.details.area ? c.details.area : ""].filter(Boolean);
    const save = c.demo ? vibeDemoSave("person", c.id, c.firstName) : realSave(c, `data-kind="person" data-ref="${esc(c.ref)}" data-first="${name}"`, c.firstName);
    return `
      <li>
        <article class="vibe-card${c.demo ? " is-demo" : ""}" aria-label="${esc(c.ref)}: ${name}${c.demo ? ", demo profile" : ""}">
          <button class="vibe-card-main" type="button" data-action="person-details" data-key="${esc(key)}" aria-label="${name}: view profile">
            ${pic}
            <span class="vibe-card-text"><span class="vibe-card-name">${name}</span>${meta.length ? `<span class="vibe-card-meta">${meta.map(esc).join(" · ")}</span>` : ""}</span>
          </button>
          <p class="vibe-card-tags"><span class="vibe-ref" title="Vibe calls this pick ${esc(c.ref)}">${esc(c.ref)}</span>${c.demo ? `<span class="vibe-tag vibe-tag-dark">${DEMO_PERSON_LABEL}</span>` : c.sample ? `<span class="vibe-tag">Sample</span>` : ""}${c.match === "exact" ? `<span class="vibe-tag">Strong match</span>` : c.match ? `<span class="vibe-tag">Partial match</span>` : ""}</p>
          ${why.length ? `<ul class="vibe-why" aria-label="What you have in common">${why.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}
          <div class="vibe-card-act">${rmPrimary(c, key)}${isRenter() ? save : ""}</div>
        </article>
      </li>`;
  }

  // A room among Vibe's picks; Details is the same room details box as everywhere else.
  function vibeRoomCard(c) {
    const key = `vibe:${c.ref}`;
    chatCards.set(key, c);
    const u = c.unit;
    const save = u.demo ? vibeDemoSave("room", u.id, u.name) : realSave(c, `data-kind="room" data-unit="${esc(u.id)}"`, u.name);
    const why = c.mainMiss ? `<ul class="vibe-why is-miss" aria-label="What doesn't fit"><li>${esc(c.mainMiss)}</li></ul>` : c.highlights && c.highlights.length ? `<ul class="vibe-why" aria-label="Why it fits">${c.highlights.slice(0, 2).map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : "";
    return `
      <li>
        <article class="vibe-card${u.demo ? " is-demo" : ""}" aria-label="${esc(c.ref)}: ${esc(u.name)}${u.demo ? ", demo listing" : ""}">
          <button class="vibe-card-main" type="button" data-action="chat-details" data-key="${esc(key)}" aria-label="${esc(u.name)}: view details">
            <span class="vibe-pic is-room" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false">${ART[ART_FOR[u.kind] || "house"]}</svg></span>
            <span class="vibe-card-text">
              <span class="vibe-card-name">${esc(u.name)}</span>
              <span class="vibe-card-meta">${esc(u.area)}${c.km != null ? ` · ${c.km} km from Brandeis` : ""}</span>
              <span class="vibe-card-meta">${u.demo ? shareLine(u) : priceLine(u)} · from ${fmtDate(u.move_in_date)}</span>
            </span>
          </button>
          <p class="vibe-card-tags"><span class="vibe-ref" title="Vibe calls this pick ${esc(c.ref)}">${esc(c.ref)}</span>${u.demo ? `<span class="vibe-tag vibe-tag-dark">${DEMO_LISTING_LABEL}</span>` : u.sample ? `<span class="vibe-tag">Sample</span>` : ""}<span class="vibe-tag">${c.match === "exact" ? "Matches everything" : "Partial match"}</span>${!u.demo && myInterests.has(u.id) ? `<span class="vibe-tag">Request sent</span>` : ""}</p>
          ${why}
          <div class="vibe-card-act"><button class="rm-hey rm-hey-plain" type="button" data-action="chat-details" data-key="${esc(key)}" aria-label="Details: ${esc(u.name)}">Details</button>${isRenter() ? save : ""}</div>
        </article>
      </li>`;
  }

  // Vibe's picks: compact cards under the latest reply, straight from the current results (the same matching, scores
  // and reasons as everywhere else). Nothing is shown unless the matching found someone or something.
  function vibePicks(m) {
    const r = chat.results;
    // What the reply searched; otherwise what the renter is looking for (the picks follow every change, such as
    // loosening a must-have, and a search that found no room still gets what would help).
    const peopleOk = r.people && r.people.status === "ok";
    const roomsShown = r.rooms && (r.rooms.status === "ok" || r.rooms.status === "none");
    const kind = m.cards.length
      ? m.cards[0].kind
      : r.goal === "room"
        ? "room"
        : peopleOk && r.goal !== "room"
          ? "person"
          : r.goal === "both" && roomsShown
            ? "room"
            : null;
    const set = kind === "room" ? r.rooms : kind === "person" ? r.people : null;
    if (!set) return "";
    if (set.status === "none") return kind === "room" ? noRoomsHtml(set) : "";
    if (set.status !== "ok" || !set.items.length) return "";
    const people = kind === "person";
    const items = vibeMore ? set.items : set.items.slice(0, VIBE_PICKS);
    const found = people ? plural(set.total, "person fits", "people fit") : `${set.total === 1 ? "1 room fits" : `${set.total} rooms fit`} your must-haves`;
    const source = chat.demo ? (people ? "Made-up demo profiles" : "Made-up demo listings") : people ? "Real renters who chose to be found" : "Real listings";
    const more =
      set.items.length > VIBE_PICKS
        ? `<button class="vibe-more" type="button" data-action="vibe-more" aria-expanded="${vibeMore}">${vibeMore ? "Show fewer" : `Show all ${set.items.length}`}</button>`
        : "";
    return `
      <section class="vibe-picks" aria-label="${people ? "Vibe's roommate picks" : "Vibe's room picks"}">
        <p class="vibe-picks-head"><strong>${people ? "Your top people right now" : "Rooms that fit right now"}</strong><span>${found}${set.preliminary ? " so far" : ""} · ${source} · from your chat answers</span></p>
        <ul class="vibe-cards" role="list">${items.map(people ? vibePersonCard : vibeRoomCard).join("")}</ul>
        ${more}
      </section>`;
  }

  function chatMessage(m, { last, chips }) {
    if (m.event) return `<li class="msg-event"><span>${esc(m.text)}</span></li>`;
    if (m.role === "user") return `<li class="msg msg-user"><span class="sr-only">You said:</span><div class="bubble">${richText(m.text)}</div></li>`;
    return `
      <li class="msg msg-bot">
        <span class="sr-only">Vibe said:</span>
        <div class="bubble">${richText(m.text)}</div>
        ${chips && m.quickReplies.length ? vibeChips(m.quickReplies) : ""}
        ${m.actions.map(actionCard).join("")}
        ${last ? vibePicks(m) : ""}
      </li>`;
  }

  function chatLogHtml() {
    const pending = vibePending
      ? `<li class="msg msg-user pending"><span class="sr-only">You said:</span><div class="bubble">${richText(vibePending)}</div></li>
         <li class="msg msg-bot typing"><div class="bubble"><span class="dots" aria-hidden="true"><span></span><span></span><span></span></span><span class="sr-only">Vibe is typing.</span></div></li>`
      : "";
    if (!chat.messages.length)
      return `<li class="msg msg-bot"><span class="sr-only">Vibe said:</span><div class="bubble"><p>${esc(VIBE_GREETING)}</p><p>What are you looking for?</p></div>${vibePending ? "" : vibeChips(GOALS)}</li>${pending}`;
    // Answer chips belong to the latest question, even if notes about answer changes came after it.
    const lastUser = chat.messages.map((m) => m.role).lastIndexOf("user");
    let lastReply = -1;
    chat.messages.forEach((m, i) => m.role === "assistant" && !m.event && (lastReply = i));
    return chat.messages.map((m, i) => chatMessage(m, { last: i === lastReply && !vibePending, chips: i === lastReply && lastReply > lastUser && !vibePending })).join("") + pending;
  }

  // "Your answers" (the chat's search criteria, with must-have or flexible) and "How it works", above the message box.
  function vibeSheetHtml() {
    if (!chat || !vibeSheet) return "";
    const close = `<button class="vibe-x vibe-x-sm" type="button" data-action="vibe-sheet" data-sheet="" aria-label="Close" title="Close">${rmIcon("close", 16)}</button>`;
    if (vibeSheet === "info") {
      const ai = chat.mode === "ai";
      return `
        <div class="vibe-sheet-top"><h3 class="vibe-sheet-title">How Vibe works${ai ? "" : " (guided mode)"}</h3>${close}</div>
        <p>${ai ? "An AI model writes Vibe's replies. Picks, scores and reasons come from coHabit's own matching, never from the AI." : "Right now Vibe follows a set of questions. Tap an answer, or type something short like a budget, a month, a town or a distance. It can't answer open-ended questions."}</p>
        <p>Your chat and answers stay on your account so you can pick up later, until you clear the chat, delete your account, or leave it unused for ${chat.keepDays || 90} days. ${ai ? (chat.aiProvider === "openrouter" ? "Replies are written by a free AI model through OpenRouter. Your messages go to OpenRouter and the model's provider, which may keep them to improve their models; other students' names and contact details never do. " : "Messages go to Anthropic (the company behind Claude) to write replies; other students' names and contact details never do. ") : ""}Please don't share phone numbers or addresses. <a href="/privacy">Privacy policy</a></p>`;
    }
    const off = chatBusy ? " disabled" : "";
    const facts = chat.memory;
    const rows = facts
      .map(
        (f) => `
        <li>
          <button class="vibe-fact" type="button" data-action="pref-edit" data-field="${esc(f.field)}"${off} aria-label="${esc(f.label)}: ${esc(f.value)}. Change"><span>${esc(f.label)}</span><strong>${esc(f.value)}</strong></button>
          ${f.mustHave === undefined ? "" : `<button class="vibe-must${f.mustHave ? " on" : ""}" type="button" data-action="chat-strict" data-field="${esc(f.field)}" data-must="${f.mustHave ? "false" : "true"}" aria-pressed="${f.mustHave}"${off} title="${f.mustHave ? "A must-have: picks that miss it are hidden. Click to make it flexible." : "Flexible: it changes the order but hides nothing. Click to make it a must-have."}">${f.mustHave ? "Must-have" : "Flexible"}</button>`}
          <button class="vibe-forget" type="button" data-action="chat-forget" data-field="${esc(f.field)}" aria-label="Forget ${esc(f.label.toLowerCase())}" title="Forget this"${off}>${rmIcon("close", 14)}</button>
        </li>`
      )
      .join("");
    return `
      <div class="vibe-sheet-top"><h3 class="vibe-sheet-title">Your chat answers</h3>${close}</div>
      <p class="vibe-sheet-note">They steer Vibe's picks and stay in this chat. Your <strong>saved preferences</strong>, which For you uses, only change when you save these to your profile and confirm.</p>
      ${
        facts.length
          ? `<ul class="vibe-facts" role="list">${rows}</ul><p class="vibe-sheet-hint">Tap an answer to change it. Must-haves filter Vibe's picks; the others only change the order.</p>`
          : `<p class="vibe-sheet-hint">Nothing yet. Answer a question and it shows up here.</p>`
      }
      <div class="vibe-sheet-actions">${facts.length ? `<button class="vibe-pill" type="button" data-action="chat-say" data-text="Save my answers to my profile"${off}>Save to my profile</button>` : ""}<a class="vibe-link" href="/preferences?from=${encodeURIComponent(location.pathname)}">Edit saved preferences</a></div>`;
  }

  const vibeErrorHtml = () => (vibeError ? `<span>${esc(vibeError.message)}</span> <button class="rm-link" type="button" data-action="vibe-retry">Try again</button>` : "");

  const vibeVisitorHtml = () => `
    <div class="vibe-scroll">
      <ol class="vibe-log" aria-label="Vibe">
        <li class="msg msg-bot">
          <div class="bubble"><p>${esc(VIBE_GREETING)}</p><p>Make a free renter account or sign in, and we'll start your vibe check.</p></div>
          <div class="vibe-cta"><a class="rm-hey rm-hey-plain" href="/signup?as=renter" data-path="renter">Create an account</a><a class="vibe-pill vibe-pill-light" href="/signin?next=/assistant">Sign in</a></div>
        </li>
      </ol>
    </div>`;

  function vibeBodyHtml() {
    if (!me.user) return vibeVisitorHtml();
    if (!chat)
      return vibeLoadError
        ? `<div class="vibe-center"><p>Vibe couldn't load just now.</p><button class="vibe-pill" type="button" data-action="vibe-reload">Try again</button></div>`
        : `<div class="vibe-center" role="status"><span class="spinner" aria-hidden="true"></span>Loading Vibe…</div>`;
    vibeStatusShown = vibeStatus();
    return `
      <div class="vibe-mode" id="chat-mode" role="status">${vibeStatusShown}</div>
      <div class="vibe-scroll" id="vibe-scroll">
        <div id="vibe-progress">${vibeProgress()}</div>
        <ol class="vibe-log" id="chat-log" role="log" aria-live="polite" aria-label="Conversation with Vibe">${chatLogHtml()}</ol>
      </div>
      <div class="vibe-foot">
        <div class="vibe-sheet" id="vibe-sheet"${vibeSheet ? "" : " hidden"}>${vibeSheetHtml()}</div>
        <div class="vibe-tools">
          <button class="vibe-tool" type="button" data-action="vibe-sheet" data-sheet="answers" id="vibe-answers-btn" aria-expanded="${vibeSheet === "answers"}" aria-controls="vibe-sheet">Your answers<span class="vibe-count" id="vibe-answers-count">${chat.memory.length || ""}</span></button>
          <button class="vibe-tool" type="button" data-action="vibe-sheet" data-sheet="info" id="vibe-info-btn" aria-expanded="${vibeSheet === "info"}" aria-controls="vibe-sheet">How it works</button>
          <button class="vibe-tool" type="button" data-action="chat-clear" id="chat-clear"${chat.messages.length && !chatBusy ? "" : " disabled"}>Clear chat</button>
        </div>
        <form class="vibe-form" id="chat-form" novalidate>
          <label class="sr-only" for="chat-input">Message Vibe (or tap an answer above)</label>
          <textarea id="chat-input" name="text" rows="1" maxlength="800" placeholder="Type a reply…" autocomplete="off" enterkeyhint="send">${esc(vibeDraft)}</textarea>
          <button class="vibe-send" type="submit" id="chat-send" aria-label="Send" title="Send"${chatBusy ? " disabled" : ""}>${rmIcon("send", 20)}</button>
        </form>
        <p class="field-error vibe-error" id="chat-error" role="alert">${vibeErrorHtml()}</p>
      </div>`;
  }

  const vibeFlag = () => (chat && chat.demo ? `<span class="rm-demo-flag" title="Demo mode is on: Vibe's picks are made up">Demo</span>` : "");

  function vibePanelHtml() {
    return `
      <aside class="vibe" id="vibe" aria-labelledby="vibe-title"${vibeOpen ? "" : " hidden"}>
        <header class="vibe-head">
          <span class="vibe-avatar" aria-hidden="true">${rmIcon("sparkle", 22)}</span>
          <div class="vibe-name"><h2 id="vibe-title" tabindex="-1">Vibe</h2><p>Roommate vibe check</p></div>
          <span id="vibe-flag">${vibeFlag()}</span>
          <button class="vibe-x" type="button" data-action="vibe-close" aria-label="Close Vibe" title="Close">${rmIcon("close", 20)}</button>
        </header>
        <div class="vibe-body" id="vibe-body">${vibeBodyHtml()}</div>
      </aside>`;
  }

  // What had focus in the panel, as a selector, so it can get focus back after a redraw.
  function focusSelector(el) {
    if (!el || el === document.body) return null;
    if (el.id) return `#${CSS.escape(el.id)}`;
    const a = el.dataset && el.dataset.action;
    if (!a) return null;
    const attrs = ["key", "field", "id", "target", "text", "sheet", "unit", "ref"]
      .filter((k) => el.dataset[k] != null)
      .map((k) => `[data-${k}="${CSS.escape(el.dataset[k])}"]`)
      .join("");
    return `[data-action="${a}"]${attrs}`;
  }
  const focusTarget = () => (vibeWide() && document.getElementById("chat-input")) || document.getElementById("vibe-title");

  // Shows the newest exchange: from your last message down, so a long reply is read from its start.
  function scrollChat() {
    const box = document.getElementById("vibe-scroll");
    const log = document.getElementById("chat-log");
    if (!box || !log || !vibeOpen) return;
    const mine = log.querySelectorAll(".msg-user");
    const from = mine[mine.length - 1];
    if (!from) return void (box.scrollTop = chat && chat.messages.length ? box.scrollHeight : 0);
    box.scrollTop = Math.max(0, from.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 12);
  }

  function vibeToolsSync() {
    const count = document.getElementById("vibe-answers-count");
    if (count) count.textContent = chat.memory.length || "";
    for (const [id, sheet] of [["vibe-answers-btn", "answers"], ["vibe-info-btn", "info"]]) document.getElementById(id)?.setAttribute("aria-expanded", String(vibeSheet === sheet));
    const clear = document.getElementById("chat-clear");
    if (clear) clear.disabled = !chat.messages.length || chatBusy;
    const send = document.getElementById("chat-send");
    if (send) send.disabled = chatBusy;
  }

  // Redraws what changed in the panel. The message box isn't redrawn, so typing ahead while Vibe replies works.
  function refreshChat({ scroll = true } = {}) {
    const body = document.getElementById("vibe-body");
    if (!body) return;
    const flag = document.getElementById("vibe-flag");
    if (flag) flag.innerHTML = vibeFlag();
    const log = document.getElementById("chat-log");
    if (!log || !chat) {
      body.innerHTML = vibeBodyHtml();
      const input = document.getElementById("chat-input");
      if (input) {
        growInput(input);
        // Opened before the chat had loaded: on laptops, focus moves on from the title to the message box.
        if (vibeWide() && document.activeElement && document.activeElement.id === "vibe-title") input.focus({ preventScroll: true });
      }
      if (scroll) scrollChat();
      return;
    }
    const panel = document.getElementById("vibe");
    const active = document.activeElement;
    const inPanel = panel.contains(active) && active.id !== "chat-input";
    const keep = inPanel ? focusSelector(active) : null;
    for (const k of [...chatCards.keys()]) if (k.startsWith("vibe:")) chatCards.delete(k);
    const status = vibeStatus();
    if (status !== vibeStatusShown) document.getElementById("chat-mode").innerHTML = vibeStatusShown = status;
    document.getElementById("vibe-progress").innerHTML = vibeProgress();
    log.innerHTML = chatLogHtml();
    const sheet = document.getElementById("vibe-sheet");
    sheet.hidden = !vibeSheet;
    sheet.innerHTML = vibeSheetHtml();
    vibeToolsSync();
    document.getElementById("chat-error").innerHTML = vibeErrorHtml();
    if (scroll) scrollChat();
    // Focus: back where it was; after an answer chip, on the next question's answers.
    const chip = !vibePending && vibeChipFocus && log.querySelector(".vibe-chips .chip");
    const input = document.getElementById("chat-input");
    if (chip && (inPanel || active === document.body || (active === input && !input.value))) chip.focus({ preventScroll: true });
    else if (inPanel) {
      const el = keep && panel.querySelector(keep);
      (el && !el.disabled ? el : focusTarget())?.focus({ preventScroll: true });
    }
    if (!vibePending) vibeChipFocus = false;
  }

  // Fetches the chat again (when the panel opens, after a confirmation, a save or Demo mode). Skipped while a
  // message is on its way: its reply brings the newest state.
  async function reloadChat() {
    if (!isRenter() || chatBusy) return;
    const seq = ++chatSeq;
    try {
      const [state] = await Promise.all([api("/api/assistant"), loadSavedIndex(), interestsLoaded ? null : loadMyInterests().then(() => (interestsLoaded = true))]);
      if (seq !== chatSeq) return;
      const demoChanged = !!state.demo !== !!me.demo;
      chat = state;
      me.demo = !!state.demo;
      vibeLoadError = false;
      // Demo mode changed elsewhere (clearing the chat also turns it off): redraw the page so the cards match Vibe.
      if (demoChanged && document.getElementById("rm-grid")) {
        if (document.getElementById("vibe")?.contains(document.activeElement) || document.activeElement === document.body) vibeFocusPending = true;
        return render(false);
      }
    } catch (e) {
      if (seq !== chatSeq) return;
      if (e.status === 401) return showView(errorView(e));
      if (chat) return toast(e.message);
      vibeLoadError = true;
    }
    refreshChat();
  }

  function growInput(el) {
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 140) + "px";
  }

  async function sendChat(text, { typed = false } = {}) {
    text = String(text || "").trim();
    if (!text || chatBusy || !chat || !document.getElementById("chat-log")) return;
    const input = document.getElementById("chat-input");
    chatBusy = true;
    vibePending = text;
    vibeError = null;
    if (typed && input) {
      input.value = vibeDraft = "";
      growInput(input);
    }
    const seq = ++chatSeq;
    refreshChat();
    let data;
    try {
      data = await api("/api/assistant/messages", { method: "POST", body: { text } });
    } catch (e) {
      chatBusy = false;
      vibePending = null;
      vibeChipFocus = false;
      if (e.status === 401) return showView(errorView(e));
      vibeError = { text, message: e.message };
      const box = document.getElementById("chat-input");
      if (typed && box && !box.value) {
        box.value = vibeDraft = text;
        growInput(box);
      }
      return refreshChat();
    }
    chatBusy = false;
    vibePending = null;
    const known = new Set(chat.messages.map((m) => m.id));
    chat.messages = chat.messages.concat(data.messages.filter((m) => !known.has(m.id)));
    if (seq === chatSeq) {
      Object.assign(chat, { memory: data.memory, saved: data.saved, results: data.results, mode: data.mode, basicReason: data.basicReason, usage: data.usage });
      vibeMore = false;
    }
    refreshChat();
    if (seq !== chatSeq) reloadChat(); // something newer changed meanwhile: fetch the latest rather than use this reply's state
  }

  // ── Opening and closing ──
  // Laptops: the page keeps working beside the panel, and the card at the top of the screen stays there while the
  // cards reflow. Phones: the panel covers the page, which can't be reached until it closes.
  function vibeInert() {
    const page = document.querySelector(".rm-page");
    if (page) page.inert = vibeOpen && !vibeWide();
  }

  // Phones: keep the panel the size of the visible area, so the message box stays above the keyboard.
  function fitVibe() {
    const panel = document.getElementById("vibe");
    const vv = window.visualViewport;
    if (!panel || !vv) return;
    panel.style.setProperty("--vibe-h", `${Math.round(vv.height)}px`);
    panel.style.setProperty("--vibe-top", `${Math.round(vv.offsetTop)}px`);
    if (document.activeElement && document.activeElement.id === "chat-input") scrollChat();
  }

  function rmAnchor() {
    if (window.scrollY <= 0) return null;
    const el = [...document.querySelectorAll(".rm-grid > li, .rm-main .empty")].find((x) => x.getBoundingClientRect().bottom > 72);
    return el ? { el, y: el.getBoundingClientRect().top } : null;
  }

  function setVibe(open, { focus = true } = {}) {
    const panel = document.getElementById("vibe");
    if (!panel) return;
    const wide = vibeWide();
    const anchor = wide ? rmAnchor() : null;
    if (open && !vibeOpen && !wide) vibePageY = window.scrollY;
    vibeOpen = open;
    panel.hidden = !open;
    document.body.classList.toggle("vibe-open", open);
    vibeInert();
    const button = document.getElementById("rm-vibe-btn");
    if (button) button.setAttribute("aria-expanded", String(open));
    if (anchor) window.scrollBy(0, anchor.el.getBoundingClientRect().top - anchor.y);
    if (!open && vibePageY != null) {
      window.scrollTo(0, vibePageY);
      vibePageY = null;
    }
    if (open) {
      fitVibe();
      scrollChat();
      if (isRenter()) reloadChat();
      if (focus) focusTarget()?.focus({ preventScroll: true });
    } else if (focus) button?.focus({ preventScroll: true });
  }

  // After the Roommates page is drawn (also after a tab switch or Demo mode while the panel is open).
  function vibeMount() {
    document.body.classList.toggle("vibe-open", vibeOpen);
    vibeInert();
    if (!vibeOpen) return;
    fitVibe();
    if (chat) {
      const input = document.getElementById("chat-input");
      if (input) growInput(input);
      scrollChat();
    }
    if (isRenter()) reloadChat();
    if (vibeFocusPending) focusTarget()?.focus({ preventScroll: true });
    vibeFocusPending = false;
  }

  // /assistant (the old assistant page) opens Vibe on Roommates: For you for renters, Explore for visitors.
  function vibeEntry() {
    if (me.user && me.user.accountType !== "renter") return gate("renter");
    vibeOpen = true;
    vibeFocusPending = true;
    navigate(isRenter() ? "/roommates/for-you" : "/roommates/explore", true);
    return null;
  }

  // Where focus goes back to when a details or connect box closes, if what opened it was redrawn meanwhile.
  let dialogReturn = null;
  const rememberReturn = () => (dialogReturn = focusSelector(document.activeElement));
  function restoreDialogFocus() {
    setTimeout(() => {
      if (document.querySelector("dialog[open]")) return; // another box is still open; this runs again when it closes
      const sel = dialogReturn;
      dialogReturn = null;
      if (!sel || (document.activeElement && document.activeElement !== document.body)) return;
      const el = document.querySelector(sel) || (sel.includes("vibe:") && focusTarget());
      el?.focus({ preventScroll: true });
    });
  }

  async function chatRequest(path, options, okText) {
    try {
      const data = await api(path, options);
      if (okText) toast(okText);
      return data;
    } catch (e) {
      if (e.status === 401) showView(errorView(e));
      else toast(e.message);
      return null;
    }
  }

  async function decideChatAction(button, decision) {
    if (chatBusy) return;
    const card = button.closest(".action-card");
    const id = button.dataset.id;
    const errorEl = card.querySelector(".field-error");
    const body = { decision };
    if (decision === "confirm") {
      const note = card.querySelector("textarea[name=note]");
      if (note) body.note = note.value;
      const share = card.querySelector("input[name=share_email]");
      if (share) body.shareEmail = share.checked;
      const profile = card.querySelector("input[name=share_profile]");
      if (profile) body.shareProfile = profile.checked;
    }
    card.querySelectorAll("button").forEach((b) => (b.disabled = true));
    errorEl.textContent = "";
    try {
      const data = await api(`/api/assistant/actions/${encodeURIComponent(id)}`, { method: "POST", body });
      if (data.interest) myInterests.add(data.interest.unitId);
      if (decision === "confirm") toast(data.interest ? "Request sent. The landlord can reply by email." : "Saved to your profile. For you is up to date.");
      await reloadChat();
      if (data.preferences) rmReload();
    } catch (e) {
      if (e.status === 401) return showView(errorView(e));
      if (e.status === 409 || e.status === 404) return reloadChat().then(() => toast(e.message));
      errorEl.textContent = e.message;
      card.querySelectorAll("button").forEach((b) => (b.disabled = false));
    }
  }

  // ── Details: a room (the existing details box) or a person ──
  function openChatDetails(key) {
    const c = chatCards.get(key);
    const dialog = document.getElementById("details");
    if (!c || !c.unit || !dialog) return;
    const u = c.unit;
    const where =
      u.location && u.location.precision === "exact" && u.location.address
        ? `<p class="small">${esc(u.location.address)}</p>`
        : u.location && u.demo
          ? `<p class="small muted">A made-up spot in this neighborhood, shown as an approximate area (about 500 m wide). There is no real address.</p>`
          : u.location
          ? `<p class="small muted">The landlord shares an approximate area only (about 500 m wide), not the street address.</p>`
          : `<p class="small muted">No map location given.</p>`;
    dialog.querySelector(".details-body").innerHTML = `
      ${roomPicture(u, { large: true })}
      ${photoCredit(u)}
      <div class="card-top"><h2 id="details-title" class="card-title">${esc(u.name)}</h2><span class="card-tags">${c.match ? matchPill(c.match) : ""}${u.demo ? demoListingTag : u.sample ? `<span class="tag">Sample (fictional)</span>` : ""}</span></div>
      <p class="muted small">${esc(u.area)}${c.km != null ? ` · about ${c.km} km from Brandeis in a straight line` : ""}</p>
      ${where}
      <p class="mini-stats">${rentLine(u)} · from ${fmtDate(u.move_in_date)}</p>
      ${u.description ? `<p class="desc">${esc(u.description)}</p>` : `<p class="small muted">No description.</p>`}
      ${demoFacts(u)}
      ${c.fits && (c.fits.length || c.misses.length) ? `<h3 class="details-h">How it fits</h3>${fitLists(c)}` : ""}
      ${u.demo ? `<p class="hint">${DEMO_LISTING_LABEL} Made up so you can try coHabit (${esc(u.id)}).</p>` : `<p class="hint">Listings don't record lease length, utilities, furnishing or fees unless the description says so. Ask the landlord.</p>`}
      ${u.demo && isRenter() ? `<div class="mini-actions">${demoSaveButton("room", u.id)}</div>` : ""}
      ${interestFooter(u)}`;
    if (!document.querySelector("dialog[open]")) rememberReturn();
    if (!dialog.open) dialog.showModal();
  }

  function personDetailsHtml(c, key) {
    const r = c.request;
    const why = !c.theyShare
      ? `${esc(c.firstName)} hasn't chosen to share their budget, area, move-in month or lifestyle answers.`
      : !c.youShare
        ? `${esc(c.firstName)} shares these with matches who share theirs. Turn on “Share my details with my matches” in <a href="/preferences#roommate-matching">your preferences</a> to see them.`
        : "";
    // Demo profiles also say what they're looking for (lease, rooms, furnishing); real renters' searches stay private.
    const extra = c.details
      ? [["Lease", c.details.lease], ["Looking for", c.details.rooms], ["Furnishing", c.details.furnished], ["Distance", c.details.distance]].filter(([, v]) => v)
      : [];
    const profile = c.details
      ? `<dl class="pdetails">
           <div><dt>Budget</dt><dd>${esc(c.details.budget)}</dd></div>
           <div><dt>Move-in</dt><dd>${esc(c.details.moveIn)}</dd></div>
           <div><dt>Looking in</dt><dd>${esc(c.details.area)}</dd></div>
           ${extra.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}
         </dl>
         <h3 class="details-h">Lifestyle</h3><ul class="reasons" aria-label="Lifestyle">${c.details.lifestyle.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`
      : `<p class="small muted">${why}</p>`;
    const differences = c.differences
      ? c.differences.length
        ? `<ul class="miss-list">${c.differences.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>`
        : `<p class="small muted">None: your lifestyle answers match.</p>`
      : `<p class="small muted">${c.differenceCount ? `${plural(c.differenceCount, "lifestyle answer differs", "lifestyle answers differ")}. Talk them through before deciding.` : "None: your lifestyle answers match."}</p>`;
    let actions = "";
    const connect = key.startsWith("rm:") || key.startsWith("saved:") ? "Say hey" : "Connect";
    if (c.demo) actions = `${demoSaveButton("person", c.id)}<button class="btn" type="button" data-action="connect-open" data-key="${esc(key)}">${connect} (preview)</button>`;
    else if (!r) actions = `<button class="btn" type="button" data-action="connect-open" data-key="${esc(key)}">${connect}</button>`;
    else if (r.status === "pending" && r.direction === "out") actions = `<button class="btn btn-quiet" type="button" data-action="req-withdraw" data-id="${esc(r.id)}">Cancel request</button>`;
    else if (r.status === "pending") actions = `<button class="btn btn-quiet" type="button" data-action="req-decline" data-id="${esc(r.id)}">Decline</button><button class="btn" type="button" data-action="req-accept" data-id="${esc(r.id)}">Accept</button>`;
    else if (r.status === "accepted") actions = `<button class="btn" type="button" data-action="messages-open" data-id="${esc(r.id)}" data-name="${esc(c.firstName)}">Message</button>`;
    if (!c.demo) actions = personSave(c, key, "button") + actions;
    return `
      <div class="person-head big">
        ${personAvatar(c)}
        <div class="person-name"><h2 id="details-title" class="card-title">${esc(c.firstName)}</h2>${c.about ? `<p class="small muted">${esc(c.about)}</p>` : ""}</div>
        ${c.score != null ? `<span class="pill pill-ok">${c.score}% compatible</span>` : c.compatible === false ? `<span class="pill pill-off">Not a match</span>` : ""}
      </div>
      <div class="res-card-top">${c.score != null ? matchPill(c.match || (c.mainMiss ? "partial" : "exact"), true) : ""}${c.demo ? demoPersonTag : ""}${c.sample ? sampleTagSmall : ""}${requestBadge(r)}</div>
      ${c.intro ? `<p class="desc">${esc(c.intro)}</p>` : ""}
      ${profile}
      ${c.interests && c.interests.length ? `<h3 class="details-h">Interests</h3><ul class="reasons" aria-label="Interests">${c.interests.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
      ${
        c.compatible === false
          ? `<h3 class="details-h">Why coHabit doesn't match you</h3><ul class="miss-list">${(c.notMatching || []).map((f) => `<li>${esc(f)}</li>`).join("")}</ul>`
          : c.score == null && c.demo
            ? `<p class="small muted">Not compared with you: ${isRenter() ? `<a href="/preferences">save your preferences</a> to see what you have in common.` : "sign in as a renter and save your preferences to see what you have in common."}</p>`
            : `<h3 class="details-h">What you have in common</h3>
      <ul class="fit-list">${c.fits.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>`
      }
      ${c.score == null && c.demo && c.compatible !== false ? "" : `<h3 class="details-h">Differences</h3>
      ${differences}`}
      ${c.email ? `<p class="small">Email they chose to share: <a href="mailto:${esc(c.email)}">${esc(c.email)}</a></p>` : ""}
      <p class="hint">${
        c.demo
          ? `${DEMO_PERSON_LABEL} Not a real student, with no contact details (${esc(c.id || "")}). Connecting is a preview only; nothing is sent and nobody is notified.`
          : r && r.status === "pending" && r.direction === "in"
            ? `${esc(c.firstName)} sent you a request. Accepting lets you message each other here; your email stays private.`
            : r && r.status === "accepted"
              ? "You're connected. Messages stay on coHabit."
              : "Connecting sends your first name and your note. Your email stays private unless you chose to share it with matches."
      }</p>
      <div class="actions details-actions person-actions"><button class="btn btn-quiet" type="button" data-action="details-close">Close</button>${actions}</div>`;
  }

  function openPersonDetails(key) {
    const c = chatCards.get(key);
    const dialog = document.getElementById("details");
    if (!c || !dialog) return;
    dialog.querySelector(".details-body").innerHTML = personDetailsHtml(c, key);
    dialog.dataset.person = key;
    if (!document.querySelector("dialog[open]")) rememberReturn();
    if (!dialog.open) dialog.showModal();
  }

  // ── Connect: an editable introduction, sent only on "Send request" ──
  function openConnect(key) {
    const c = chatCards.get(key);
    const dialog = document.getElementById("connect");
    if (!c || !dialog) return;
    const common = (c.highlights || []).map((h) => h[0].toLowerCase() + h.slice(1));
    document.getElementById("connect-title").textContent = c.demo ? `Introduce yourself to ${c.firstName} (preview)` : `Introduce yourself to ${c.firstName}`;
    document.getElementById("connect-info").textContent = c.demo
      ? "Demo profile: this is a preview. Nothing will be sent."
      : `${c.firstName} will see your first name, this note, and what you have in common. Nothing is sent until you click Send request.`;
    document.getElementById("connect-intro").value = `Hi ${c.firstName}! ${common.length ? `I saw we have a few things in common (${common.join("; ")}). ` : ""}Want to talk about rooming together?`;
    document.getElementById("connect-send").textContent = c.demo ? "Preview send" : "Send request";
    document.getElementById("connect-help").hidden = !(aiHelpOn() && isRenter());
    document.getElementById("connect-error").textContent = "";
    dialog.dataset.key = key;
    if (!document.querySelector("dialog[open]")) rememberReturn();
    dialog.showModal();
    document.getElementById("connect-intro").focus();
  }

  async function sendConnect() {
    const dialog = document.getElementById("connect");
    const c = chatCards.get(dialog.dataset.key);
    const intro = document.getElementById("connect-intro").value;
    const errorEl = document.getElementById("connect-error");
    if (!c) return dialog.close();
    if (c.demo) {
      dialog.close();
      toast("Demo only, nothing sent.");
      const box = document.querySelector("#details .details-actions");
      if (box && !box.querySelector(".demo-sent")) box.insertAdjacentHTML("afterbegin", `<p class="small muted demo-sent">Demo only, nothing sent.</p>`);
      return;
    }
    const send = document.getElementById("connect-send");
    send.disabled = true;
    errorEl.textContent = "";
    try {
      const d = await api("/api/roommates/requests", { method: "POST", body: { handle: c.handle, intro } });
      c.request = { id: d.request.id, status: "pending", direction: "out" };
      dialog.close();
      toast(`Request sent to ${c.firstName}. Nothing else is shared unless they accept.`);
      afterPeopleChange(dialog.dataset.key);
    } catch (e) {
      if (e.status === 401) return showView(errorView(e));
      errorEl.textContent = e.message;
    } finally {
      send.disabled = false;
    }
  }

  // Keeps every place a person shows up in step after a request changes.
  function afterPeopleChange(key) {
    if (document.getElementById("chat-log")) refreshChat({ scroll: false });
    if (document.getElementById("rm-grid")) rmRefresh();
    if (key && key.startsWith("vibe:")) rmReload();
    else if (key && key.startsWith("rm:") && chat && document.getElementById("chat-log")) reloadChat();
    // On Saved: the person's card shows the new request status too.
    const savedItem = key && key.startsWith("saved:") ? document.querySelector(`.rm-saved [data-key="${CSS.escape(key)}"]`)?.closest("li") : null;
    if (savedItem && chatCards.get(key)) savedItem.outerHTML = savedCard(chatCards.get(key));
    const dialog = document.getElementById("details");
    if (dialog.open && dialog.dataset.person && chatCards.get(dialog.dataset.person)) dialog.querySelector(".details-body").innerHTML = personDetailsHtml(chatCards.get(dialog.dataset.person), dialog.dataset.person);
    loadRequests();
  }

  // ── Requests: incoming, sent, connected ──
  let lastRequests = null;
  async function loadRequests() {
    const body = document.getElementById("requests-body");
    if (!body) return;
    try {
      lastRequests = await api("/api/roommates/requests");
    } catch {
      body.innerHTML = `<p class="small muted">Couldn't load your requests. Try again in a moment.</p>`;
      return;
    }
    body.innerHTML = requestsHtml(lastRequests);
    const count = document.getElementById("req-count");
    if (count) count.textContent = lastRequests.incoming.length || "";
    setRmBadge(lastRequests.incoming.length);
    const fold = document.getElementById("fold-requests");
    if (fold && lastRequests.incoming.length) fold.open = true;
  }

  function requestsHtml(d) {
    const none = !d.incoming.length && !d.outgoing.length && !d.connected.length && !d.closed.length;
    if (none) return `<p class="small muted">No requests yet. When you introduce yourself to a possible roommate, or someone introduces themselves to you, it shows up here.</p>`;
    const when = (r) =>
      `${r.direction === "out" ? "Sent" : "Received"} ${esc(fmtJoined(r.createdAt))}${r.decidedAt ? ` · ${{ accepted: "accepted", declined: "declined", withdrawn: "cancelled" }[r.status] || "answered"} ${esc(fmtJoined(r.decidedAt))}` : ""}`;
    const row = (r, extra) => `
      <li class="req">
        <div class="req-top"><span class="avatar-pic avatar-sm" aria-hidden="true">${esc(initials(r.firstName))}</span><strong>${esc(r.firstName)}</strong>${requestBadge(r)}</div>
        <p class="small muted">${when(r)}</p>
        ${r.intro ? `<p class="small desc">“${esc(r.intro)}”</p>` : ""}
        ${extra || ""}
      </li>`;
    const commonLine = (r) =>
      r.shared && r.shared.length ? `<p class="small muted">In common: ${esc(r.shared.slice(0, 3).join(", "))}${r.details ? ` · Budget ${esc(r.details.budget)}, ${esc(r.details.area)}` : ""}</p>` : "";
    const section = (title, list, extra) => (list.length ? `<h3 class="details-h">${title}</h3><ul class="reqs" role="list">${list.map((r) => row(r, extra(r))).join("")}</ul>` : "");
    return (
      section("Wants to connect with you", d.incoming, (r) =>
        `${commonLine(r)}<div class="actions"><button class="btn btn-small" type="button" data-action="req-accept" data-id="${esc(r.id)}">Accept</button><button class="btn btn-small btn-quiet" type="button" data-action="req-decline" data-id="${esc(r.id)}">Decline</button></div>`
      ) +
      section("Connected", d.connected, (r) => `<div class="actions"><button class="btn btn-small" type="button" data-action="messages-open" data-id="${esc(r.id)}" data-name="${esc(r.firstName)}">Message${r.messages ? ` (${r.messages})` : ""}</button></div>`) +
      section("Waiting for a reply", d.outgoing, (r) => `<div class="actions"><button class="btn btn-small btn-quiet" type="button" data-action="req-withdraw" data-id="${esc(r.id)}">Cancel request</button></div>`) +
      section("Earlier", d.closed, () => "")
    );
  }

  async function decideRequest(id, action) {
    if (action === "withdraw" && !(await confirmDialog({ title: "Cancel this request?", text: "They won't see it any more. You can send a new one later.", confirmLabel: "Cancel request", cancelLabel: "Keep it" }))) return;
    if (action === "decline" && !(await confirmDialog({ title: "Decline this request?", text: "They'll see it was declined and can't send you another.", confirmLabel: "Decline" }))) return;
    try {
      const d = await api(`/api/roommates/requests/${encodeURIComponent(id)}`, { method: "POST", body: { action } });
      toast(action === "withdraw" ? "Request cancelled." : d.message);
    } catch (e) {
      if (e.status === 401) return showView(errorView(e));
      toast(e.message);
    }
    // Refresh everything that shows this person's status.
    if (chat && document.getElementById("chat-log")) reloadChat();
    await rmReload();
    const dialog = document.getElementById("details");
    if (dialog.open && dialog.dataset.person) dialog.close();
    loadRequests();
  }

  // ── Messages between two connected renters ──
  async function openMessages(id, name) {
    const dialog = document.getElementById("messages");
    document.getElementById("messages-title").textContent = `Messages with ${name || "your match"}`;
    document.getElementById("msgs-error").textContent = "";
    dialog.dataset.id = id;
    document.getElementById("msgs-log").innerHTML = `<li class="small muted">Loading…</li>`;
    if (!dialog.open) dialog.showModal();
    try {
      renderMessages(await api(`/api/roommates/requests/${encodeURIComponent(id)}/messages`));
    } catch (e) {
      document.getElementById("msgs-log").innerHTML = `<li class="small muted">${esc(e.message)}</li>`;
    }
    document.getElementById("msgs-input").focus();
  }

  function renderMessages(d) {
    const log = document.getElementById("msgs-log");
    log.innerHTML = d.messages.length
      ? d.messages.map((m) => `<li class="msg ${m.mine ? "msg-user" : "msg-bot"}"><span class="sr-only">${m.mine ? "You:" : `${esc(d.with)}:`}</span><div class="bubble">${richText(m.body)}</div></li>`).join("")
      : `<li class="small muted">No messages yet. Say hi!</li>`;
    log.scrollTop = log.scrollHeight;
  }

  async function sendRoommateMessage(form) {
    const dialog = document.getElementById("messages");
    const input = document.getElementById("msgs-input");
    const errorEl = document.getElementById("msgs-error");
    const body = input.value.trim();
    if (!body) return;
    errorEl.textContent = "";
    const btn = form.querySelector("[type=submit]");
    btn.disabled = true;
    try {
      renderMessages(await api(`/api/roommates/requests/${encodeURIComponent(dialog.dataset.id)}/messages`, { method: "POST", body: { body } }));
      input.value = "";
    } catch (e) {
      if (e.status === 401) return showView(errorView(e));
      errorEl.textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  }

  // ── "I'm interested" kept in step everywhere it shows: result cards, Details, Saved, Listings ──
  function setInterest(unitId, sent) {
    if (sent) myInterests.add(unitId);
    else myInterests.delete(unitId);
    document.querySelectorAll(`[data-interest="${CSS.escape(unitId)}"]`).forEach((box) => (box.innerHTML = interestState(unitId)));
    if (document.getElementById("chat-log")) refreshChat({ scroll: false });
    refreshContacted().catch(() => {});
  }

  // ── Admin ────────────────────────────────────────────────────────────────────
  async function adminPage() {
    if (!me.user) return signInView("/admin");
    const [{ users }, ai, demo] = await Promise.all([api("/api/admin/users"), api("/api/admin/assistant").catch(() => null), api("/api/admin/demo").catch(() => null)]);
    const detail = (u) =>
      u.accountType === "landlord"
        ? plural(u.unitCount, "unit", "units")
        : u.accountType === "renter"
          ? u.hasPreferences
            ? "Preferences saved"
            : "No preferences yet"
          : "Not started";
    const rows = users
      .map(
        (u) => `
        <tr>
          <td><span class="person"><span class="avatar" aria-hidden="true">${esc(initials(u.name || u.email))}</span><span class="name">${esc(u.name)}${u.role === "admin" ? ` <span class="badge">Admin</span>` : ""}${u.isSample ? ` <span class="badge badge-sample">Sample</span>` : ""}</span></span></td>
          <td data-label="Email">${esc(u.email)}</td>
          <td data-label="Account type">${u.accountType ? esc(u.accountType[0].toUpperCase() + u.accountType.slice(1)) : "Not chosen yet"}</td>
          <td data-label="Joined">${esc(fmtJoined(u.joinedAt))}</td>
          <td data-label="Activity">${esc(detail(u))}</td>
        </tr>`
      )
      .join("");
    // Counts are real people only; fictional sample accounts are counted separately.
    const real = users.filter((u) => !u.isSample);
    const samples = users.length - real.length;
    return {
      title: "Users",
      html: `
      <div class="heading-row">
        <div class="heading">
          <h1 tabindex="-1">Users</h1>
          <p class="muted">Everyone who has signed in. Read only.</p>
        </div>
        <div class="actions"><a class="btn btn-quiet" href="/admin/survey">Check-in survey</a><a class="btn btn-quiet" href="/admin/import">Import listings</a></div>
      </div>
      <dl class="tiles">
        ${tile("People", real.length)}
        ${tile("Landlords", real.filter((u) => u.accountType === "landlord").length)}
        ${tile("Renters", real.filter((u) => u.accountType === "renter").length)}
        ${samples ? tile("Sample accounts", samples, "fictional, not counted") : ""}
      </dl>
      ${ai ? (ai.provider === "openrouter" ? aiAdminHtml(ai) : assistantUsageHtml(ai)) : ""}
      ${demo ? adminDemoHtml(demo) : ""}
      <table class="tenants users">
        <thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Account type</th><th scope="col">Joined</th><th scope="col">Activity</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`,
    };
  }

  // Admin: Quick check-in results. Answers and who answered (renter, landlord, guest), never names or emails.
  const RESPONDENT = { renter: "Renter", landlord: "Landlord", member: "Signed in", guest: "Guest" };
  async function adminSurveyPage() {
    if (!me.user) return signInView("/admin/survey");
    const want = new URLSearchParams(location.search).get("demo");
    const filter = ["real", "demo"].includes(want) ? want : "all";
    const d = await api(`/api/admin/survey?demo=${filter}`);
    const s = d.survey;
    const pct = (n, of) => (of ? Math.round((n / of) * 100) : 0);
    const label = (q, v) => (q.options.find((o) => o.value === v) || { label: v }).label;
    const filterLink = (value, text) =>
      `<a class="seg-link" href="/admin/survey${value === "all" ? "" : `?demo=${value}`}"${filter === value ? ' aria-current="true"' : ""}>${text}</a>`;
    const questions = s.questions
      .map((q, i) => {
        const r = d.questions.find((x) => x.key === q.key);
        return `
        <section class="survey-q" aria-labelledby="sq-h-${q.key}">
          <h3 id="sq-h-${q.key}">${i + 1}. ${esc(q.text)}</h3>
          <p class="small muted">${plural(r.answered, "person answered", "people answered")}${q.multi ? " · more than one answer allowed, so shares can add up to over 100%" : ""}</p>
          <table class="survey-table">
            <thead><tr><th scope="col">Answer</th><th scope="col">People</th><th scope="col">Share of those who answered</th></tr></thead>
            <tbody>${q.options
              .map((o) => {
                const n = r.counts[o.value];
                const p = pct(n, r.answered);
                return `<tr><th scope="row">${esc(o.label)}</th><td>${n}</td><td><span class="bar" aria-hidden="true"><span style="width:${p}%"></span></span> ${p}%</td></tr>`;
              })
              .join("")}</tbody>
          </table>
        </section>`;
      })
      .join("");
    const rows = d.responses
      .map((r) => {
        const answers = s.questions
          .filter((q) => r.answers[q.key] != null)
          .map((q) => `<li><span class="muted">${s.questions.indexOf(q) + 1}.</span> ${esc([].concat(r.answers[q.key]).map((v) => label(q, v)).join("; "))}</li>`)
          .join("");
        return `
        <tr>
          <td data-label="Sent">${esc(new Date(r.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}</td>
          <td data-label="From">${esc(RESPONDENT[r.respondent] || r.respondent)}${r.demo ? ` <span class="badge badge-sample">Demo mode</span>` : ""}${r.points ? ` <span class="badge">+${r.points} pts</span>` : ""}${r.page ? `<br><span class="small muted">from ${esc(r.page)}</span>` : ""}</td>
          <td data-label="Answers">${answers ? `<ul class="plain-list small">${answers}</ul>` : `<span class="muted small">No answers</span>`}</td>
          <td data-label="Comment">${r.comment ? `<p class="small desc">${esc(r.comment)}</p>` : `<span class="muted small">None</span>`}</td>
        </tr>`;
      })
      .join("");
    return {
      title: "Check-in survey",
      html: `
      <p class="back"><a href="/admin">← Users</a></p>
      <div class="heading-row">
        <div class="heading">
          <h1 tabindex="-1">Quick check-in results</h1>
          <p class="muted">Every question is optional. Shown without names or emails. Responses sent while Demo mode was on are labeled.</p>
          <p><button class="btn btn-small btn-quiet" type="button" data-action="ai-themes">Find themes in the comments (AI)</button></p>
          <div id="ai-themes"></div>
        </div>
        <a class="btn btn-quiet" href="/api/admin/survey.csv${filter === "all" ? "" : `?demo=${filter}`}" download>Download CSV</a>
      </div>
      <nav class="seg-links" aria-label="Which responses">${filterLink("all", "All responses")}${filterLink("real", "Without Demo mode")}${filterLink("demo", "Demo mode only")}</nav>
      <dl class="tiles">
        ${tile("Responses", d.total, d.withComment ? plural(d.withComment, "with a comment", "with a comment") : "")}
        ${tile("Signed in", d.respondents.renter + d.respondents.landlord + d.respondents.member, `${d.respondents.renter} renters, ${d.respondents.landlord} landlords`)}
        ${tile("Guests", d.respondents.guest)}
        ${tile("Sent in Demo mode", d.demo)}
        ${tile("Points awarded", d.pointsAwarded, `${s.points} each, once per person`)}
      </dl>
      ${d.total ? questions : emptyState("No responses yet", "Answers appear here as people send the Quick check-in from the feedback icon in the top bar.")}
      ${
        d.total
          ? `<section aria-labelledby="sr-h">
        <div class="section-heading"><h2 id="sr-h">Responses</h2><span class="muted small">${d.responses.length < d.total ? `newest ${d.responses.length} of ${d.total}; the CSV has all` : "newest first"}</span></div>
        <table class="tenants survey-responses">
          <thead><tr><th scope="col">Sent</th><th scope="col">From</th><th scope="col">Answers</th><th scope="col">Comment</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </section>`
          : ""
      }`,
    };
  }

  // Totals only: no chat content is ever shown to the admin.
  function assistantUsageHtml(ai) {
    const week = ai.last7Days.reduce((sum, d) => ({ replies: sum.replies + d.replies, usd: sum.usd + d.estimatedUsd }), { replies: 0, usd: 0 });
    return `
      <section aria-labelledby="ai-heading">
        <div class="section-heading"><h2 id="ai-heading">AI assistant</h2><span class="muted small">${ai.aiConfigured ? `On · ${esc(ai.model)}` : "Off: renters get basic mode"}</span></div>
        <dl class="tiles">
          ${tile("AI replies today", ai.today ? ai.today.replies : 0, `limit ${ai.limits.siteDaily} a day for the site, ${ai.limits.perUserDaily} per renter`)}
          ${tile("Estimated cost today", "$" + (ai.today ? ai.today.estimatedUsd : 0).toFixed(2), "list prices, before caching discounts")}
          ${tile("Last 7 days", "$" + week.usd.toFixed(2), plural(week.replies, "AI reply", "AI replies"))}
        </dl>
      </section>`;
  }

  // ── Admin: import external listings from an authorized source ────────────────
  let importCsv = "";
  let importFileName = "";

  const PERMISSION_OPTIONS = [
    ["", "Choose…"],
    ["publisher_authorization", "The listing website authorized republication"],
    ["licensed_provider", "A licensed data provider (license allows public display)"],
    ["landlord_permission", "The landlords gave permission"],
  ];
  const STATUS_LABEL = { ready: "Ready", excluded: "Not available", duplicate: "Duplicate", invalid: "Needs fixing", over_limit: "Over limit" };

  async function adminImportPage() {
    if (!me.user) return signInView("/admin/import");
    const data = await api("/api/admin/imports");
    importCsv = "";
    importFileName = "";
    const batchRows = data.batches
      .map(
        (b) => `
        <tr>
          <td><span class="name">${esc(b.sourceName)}</span><span class="small muted block">${esc(PERMISSION_OPTIONS.find((o) => o[0] === b.permissionBasis)?.[1] || b.permissionBasis)}</span></td>
          <td data-label="Imported">${esc(fmtJoined(b.createdAt))}${b.createdBy ? ` · ${esc(b.createdBy)}` : ""}</td>
          <td data-label="Listings">${b.rowsImported} of ${b.rowsReceived} rows</td>
          <td data-label="Status">${b.status === "imported" ? `<span class="pill pill-ok"><span class="dot" aria-hidden="true"></span>Live</span>` : `<span class="pill pill-off"><span class="dot" aria-hidden="true"></span>Rolled back ${esc(fmtJoined(b.rolledBackAt))}</span>`}</td>
          <td>${b.status === "imported" ? `<button class="btn btn-small btn-quiet" type="button" data-action="import-rollback" data-id="${esc(b.id)}">Roll back</button>` : ""}</td>
        </tr>`
      )
      .join("");
    return {
      title: "Import listings",
      html: `
      <a class="back" href="/admin">${icon("left", 16)} Users</a>
      <div class="heading">
        <h1 tabindex="-1">Import listings</h1>
        <p class="muted">Add rental listings from a source that allows coHabit to republish them. Imported listings are labeled External, link to their source, and never belong to a landlord account. Each import can be rolled back.</p>
      </div>
      <dl class="tiles">
        ${tile("Imported listings", data.externalCount, "live on Listings and the map")}
        ${tile("Sample listings", data.sampleCount, data.sampleHidden ? "hidden from public search" : "shown in public search")}
      </dl>
      <div class="notice notice-info" role="note"><span>${
        data.sampleHidden
          ? "Sample listings are hidden from Listings, the map and renters' matches. They're kept for testing."
          : "Sample listings are shown publicly. They're hidden automatically after a successful import."
      }</span><button class="btn btn-small btn-quiet" type="button" data-action="toggle-samples" data-hide="${data.sampleHidden ? "false" : "true"}">${data.sampleHidden ? "Show sample listings" : "Hide sample listings"}</button></div>

      <form class="form" id="import-form" novalidate>
        <fieldset>
          <legend>1. Permission</legend>
          ${field("source_name", "Source name", input("source_name", 'type="text" maxlength="80" autocomplete="off" placeholder="Name of the website, provider or landlord"', ""), "Used when a row has no source_name of its own.")}
          ${field("permission_basis", "What allows coHabit to publish these listings", select("permission_basis", PERMISSION_OPTIONS, ""))}
          ${field("permission_note", "Permission details", `<textarea id="f-permission_note" name="permission_note" rows="3" maxlength="500" aria-describedby="h-permission_note e-permission_note" placeholder="Who granted it, when, and where the written permission is kept"></textarea>`, "Kept with the import for your records. Don't import anything you only found on a website.")}
        </fieldset>
        <fieldset>
          <legend>2. Listings file</legend>
          ${field("csv_file", "CSV file", `<input id="f-csv_file" name="csv_file" type="file" accept=".csv,text/csv" aria-describedby="h-csv_file e-csv_file" />`, `Use the <a href="/import-template.csv" download>CSV template</a>. Up to 500 rows; the best ${data.limit} are imported.`)}
          <details class="columns-help">
            <summary>What goes in each column</summary>
            <ul class="small">
              <li><strong>source_url</strong> (required): the listing's https:// page on the source.</li>
              <li><strong>property_name</strong> or <strong>address</strong>, and <strong>city</strong> or <strong>zip</strong> (Massachusetts only).</li>
              <li><strong>rent</strong>: one amount, no ranges. <strong>rent_basis</strong>: <em>unit</em> (whole apartment) or <em>room</em>.</li>
              <li><strong>bedrooms</strong> (or "studio"), <strong>bathrooms</strong>, <strong>fees</strong>, <strong>available_date</strong>.</li>
              <li><strong>listing_status</strong>: active or available; rented, expired and unavailable rows are skipped.</li>
              <li><strong>source_posted_date</strong>, <strong>source_updated_date</strong>, <strong>retrieved_date</strong> as YYYY-MM-DD.</li>
              <li><strong>latitude</strong>, <strong>longitude</strong> are used only if <strong>coordinates_permitted</strong> is yes.</li>
              <li><strong>photo_url</strong> is used only with a <strong>photo_license</strong> that allows reuse.</li>
              <li>Leave anything you don't have blank. Nothing is filled in for you.</li>
            </ul>
          </details>
        </fieldset>
        <p class="form-error" id="form-error" role="alert"></p>
        <div class="actions"><button class="btn" type="button" data-action="import-preview">Preview import</button></div>
      </form>
      <section id="import-preview" aria-live="polite"></section>

      <section aria-labelledby="batches-heading">
        <div class="section-heading"><h2 id="batches-heading">Past imports</h2></div>
        ${
          data.batches.length
            ? `<table class="tenants batches"><thead><tr><th scope="col">Source</th><th scope="col">Imported</th><th scope="col">Listings</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead><tbody>${batchRows}</tbody></table>`
            : emptyState("No imports yet", "Preview a CSV file above. Nothing is saved until you confirm the import.")
        }
      </section>`,
    };
  }

  function importBody(form, withPermission) {
    const body = { csv: importCsv, sourceName: form.elements.source_name.value.trim() };
    if (withPermission) {
      body.permission = { basis: form.elements.permission_basis.value, note: form.elements.permission_note.value.trim() };
      body.confirm = document.getElementById("import-confirm")?.checked === true;
    }
    return body;
  }

  function previewHtml(p) {
    const s = p.summary;
    const rows = p.rows
      .map((r) => {
        const l = r.listing;
        const notes = r.reasons.concat(r.warnings).map(esc).join("; ");
        const kind = r.status === "ready" ? "ok" : r.status === "invalid" ? "bad" : "off";
        return `<tr>
          <td data-label="Row">${r.row}</td>
          <td data-label="Status"><span class="pill pill-${kind}"><span class="dot" aria-hidden="true"></span>${STATUS_LABEL[r.status]}</span></td>
          <td data-label="Listing"><span class="name">${esc(l.property_name || l.address || "(no name)")}</span><span class="small muted block">${esc([l.address !== l.property_name ? l.address : "", l.city, l.zip].filter(Boolean).join(", "))}</span></td>
          <td data-label="Rent">${l.rent != null ? `${money(l.rent)} <span class="small muted">${rentBasisLabel(l.rent_basis)}</span>` : "—"}</td>
          <td data-label="Beds / baths">${roomsLabel(l.bedrooms)} / ${l.bathrooms == null ? "—" : l.bathrooms}</td>
          <td data-label="Source date">${l.source_updated_date || l.source_posted_date ? fmtDate(l.source_updated_date || l.source_posted_date) : "—"}</td>
          <td data-label="Notes" class="note">${notes || "—"}</td>
        </tr>`;
      })
      .join("");
    return `
      <div class="section-heading"><h2>Preview</h2><span class="muted small">${plural(s.received, "row", "rows")} checked. Nothing has been saved yet.</span></div>
      <dl class="tiles">
        ${tile("Ready to import", s.ready, `best ${p.limit}: priority cities, most recent first`)}
        ${tile("Not available", s.excluded, "rented, expired or unavailable")}
        ${tile("Duplicates", s.duplicate)}
        ${tile("Need fixing", s.invalid)}
        ${s.over_limit ? tile("Over limit", s.over_limit, "import them next time") : ""}
      </dl>
      ${p.unknownColumns.length ? `<p class="hint">Ignored columns: ${p.unknownColumns.map(esc).join(", ")}</p>` : ""}
      <table class="tenants preview"><thead><tr><th scope="col">Row</th><th scope="col">Status</th><th scope="col">Listing</th><th scope="col">Rent</th><th scope="col">Beds / baths</th><th scope="col">Source date</th><th scope="col">Notes</th></tr></thead><tbody>${rows}</tbody></table>
      ${
        s.ready
          ? `<div class="import-confirm">
        <label class="check"><input type="checkbox" id="import-confirm" /><span>I confirm coHabit has permission to republish these ${plural(s.ready, "listing", "listings")}, as described above.</span></label>
        <p class="field-error" id="e-confirm"></p>
        <div class="actions"><button class="btn" type="button" data-action="import-commit">Import ${plural(s.ready, "listing", "listings")}</button></div>
      </div>`
          : emptyState("Nothing to import", "No rows are ready. Fix the rows marked Needs fixing, or check the file is the right one.")
      }`;
  }

  async function previewImportFile(button) {
    const form = document.getElementById("import-form");
    const out = document.getElementById("import-preview");
    showErrors(form, { message: "" });
    if (!importCsv.trim()) return showErrors(form, { field: "csv_file", message: "Choose a CSV file first." });
    button.disabled = true;
    button.textContent = "Checking…";
    try {
      const p = await api("/api/admin/imports/preview", { method: "POST", body: importBody(form, false) });
      out.innerHTML = previewHtml(p);
      out.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) {
      if (e.status === 401) return showView(errorView(e));
      showErrors(form, e.field === "csv" ? { field: "csv_file", message: e.message } : e);
    } finally {
      button.disabled = false;
      button.textContent = "Preview import";
    }
  }

  async function commitImport(button) {
    const form = document.getElementById("import-form");
    const body = importBody(form, true);
    document.getElementById("e-confirm").textContent = "";
    if (!body.confirm) {
      document.getElementById("e-confirm").textContent = "Tick the box to confirm coHabit may republish these listings.";
      return;
    }
    if (!(await confirmDialog({ title: "Import these listings?", text: "They go live on Listings and the map right away, labeled External. Sample listings will be hidden from public search. You can roll the import back later.", confirmLabel: "Import" }))) return;
    button.disabled = true;
    button.textContent = "Importing…";
    try {
      const r = await api("/api/admin/imports", { method: "POST", body });
      setFlash(`Imported ${plural(r.imported, "listing", "listings")}. Sample listings are now hidden from public search.`);
      render(true);
    } catch (e) {
      if (e.status === 401) return showView(errorView(e));
      button.disabled = false;
      button.textContent = "Import listings";
      const map = { permission_basis: "permission_basis", permission_note: "permission_note", csv: "csv_file" };
      if (map[e.field]) showErrors(form, { field: map[e.field], message: e.message });
      else if (e.field === "confirm") document.getElementById("e-confirm").textContent = e.message;
      else toast(e.message);
      form.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function rollbackImport(id) {
    if (!(await confirmDialog({ title: "Roll back this import?", text: "Its listings are removed from Listings and the map. The record of the import is kept.", confirmLabel: "Roll back", danger: true }))) return;
    try {
      const r = await api(`/api/admin/imports/${encodeURIComponent(id)}/rollback`, { method: "POST", body: {} });
      setFlash(`Removed ${plural(r.removed, "imported listing", "imported listings")}.${r.sampleHidden ? "" : " Sample listings are shown again."}`);
      render(false);
    } catch (e) {
      if (e.status === 401) return showView(errorView(e));
      toast(e.message);
    }
  }

  async function toggleSampleListings(hide) {
    try {
      await api("/api/admin/settings", { method: "POST", body: { hideSampleListings: hide } });
      setFlash(hide ? "Sample listings are hidden from public search." : "Sample listings are shown in public search.");
      render(false);
    } catch (e) {
      if (e.status === 401) return showView(errorView(e));
      toast(e.message);
    }
  }

  // ── Account: who you are, and delete my account ──────────────────────────────
  // ("Profile & settings" in the account menu.) Renters also see their saved preferences here.
  async function accountPage() {
    const u = me.user;
    if (!u) return signInView("/account", "Account");
    const prefs = u.accountType === "renter" ? (await api("/api/renter/preferences").catch(() => ({ preferences: null }))).preferences : null;
    const saved =
      u.accountType === "landlord"
        ? "all of your units"
        : u.accountType === "renter"
          ? "your questionnaire answers"
          : "anything you have saved";
    return {
      title: "Your account",
      brand: "Account",
      html: `
      <div class="heading"><h1 tabindex="-1">Your account</h1></div>
      <dl class="facts">
        <div class="fact"><dt>Name</dt><dd>${esc(u.name)}</dd></div>
        <div class="fact"><dt>Email</dt><dd class="wrap">${esc(u.email)}</dd></div>
        <div class="fact"><dt>Account type</dt><dd>${u.accountType ? esc(u.accountType[0].toUpperCase() + u.accountType.slice(1)) : "Not chosen yet"}${u.isAdmin ? ` <span class="badge">Admin</span>` : ""}</dd></div>
        ${u.occupation ? `<div class="fact"><dt>I'm</dt><dd>${esc(u.occupation.split(",").map((o) => ({ student: "Student", working: "Working", other: "Other" })[o] || o).join(" and "))}</dd></div>` : ""}
        ${u.company ? `<div class="fact"><dt>Company</dt><dd>${esc(u.company)}</dd></div>` : ""}
        <div class="fact"><dt>coHabit Points</dt><dd>${u.points || 0}</dd></div>
      </dl>
      <p class="muted small">${POINTS_NOTE} ${u.points ? "Thanks for your check-in." : `Earn 100 for your first <button class="link-button" type="button" data-action="survey-open">Quick check-in</button>.`}</p>
      ${u.accountType === "landlord" ? `<p class="links"><a href="/landlord">Go to your units</a></p>` : ""}
      ${
        u.accountType === "renter"
          ? `${prefs ? prefsSummary(prefs) : `<p class="links"><a href="/preferences?from=/account">Set your roommate and room preferences</a></p>`}
      <p class="links"><a href="/roommates">Roommates</a> · <a href="/rooms">Rooms for you</a> · <a href="/saved">Saved</a> · <a href="/requests/people">Requests</a></p>
      <p class="links"><a href="/setup/basics">Edit your basics and home energy</a></p>`
          : ""
      }
      <p class="muted small">Your name and email come from Google. See the <a href="/privacy">privacy policy</a> for what coHabit keeps.</p>
      <form class="form danger-zone" id="delete-account-form" novalidate>
        <fieldset>
          <legend>Delete my account</legend>
          <p>This permanently deletes your coHabit account, ${saved}, any check-in answers and coHabit Points, and signs you out. It can't be undone. Your Google account is not affected.</p>
          ${field("confirm", "Type DELETE to confirm", input("confirm", 'type="text" autocomplete="off" autocapitalize="characters" spellcheck="false"', ""))}
          <p class="form-error" id="form-error" role="alert"></p>
          <div class="actions"><button class="btn btn-danger" type="submit">Delete my account</button></div>
        </fieldset>
      </form>`,
    };
  }

  async function submitDeleteAccount(form) {
    const btn = form.querySelector("[type=submit]");
    const confirmText = form.elements.confirm.value.trim();
    if (confirmText !== "DELETE") return showErrors(form, { field: "confirm", message: "Type DELETE in capital letters to confirm." });
    btn.disabled = true;
    try {
      await api("/api/me/delete", { method: "POST", body: { confirm: confirmText } });
    } catch (e) {
      if (e.status === 401) return showView(errorView(e));
      showErrors(form, e);
      btn.disabled = false;
      return;
    }
    me = { user: null, sessionExpired: false };
    renderAccount();
    history.replaceState(null, "", "/");
    showView(messageView("Your account was deleted", "Your account and everything saved with it have been removed. You're signed out.", `<a class="btn btn-quiet" href="/">Go to home page</a>`, ""), true);
  }

  function notFound() {
    return messageView("Page not found", "This page doesn't exist or has moved.", `<a class="btn" href="/">Go to home page</a>`);
  }

  // ── Router ───────────────────────────────────────────────────────────────────
  function route(path) {
    const clean = path.replace(/\/+$/, "") || "/";
    if (clean === "/" || clean === "/index.html" || clean === "/how-it-works") return home();
    if (clean === "/privacy") return privacy();
    if (clean === "/terms") return terms();
    if (clean === "/listings") return listings();
    if (clean === "/sample") return sampleDashboard();
    if (clean === "/welcome") return welcome();
    if (clean === "/setup" || clean === "/setup/basics") return setupBasicsPage();
    if (clean === "/setup/lifestyle") return setupLifestylePage();
    if (clean === "/signin") return signInPage();
    if (clean === "/signup") return signUpPage();
    if (clean === "/forgot-password") return forgotPasswordPage();
    if (clean === "/reset-password") return resetPasswordPage();
    if (clean === "/dev/inbox") return devInboxPage();
    if (clean === "/account") return accountPage();
    if (clean === "/signin-error")
      return new URLSearchParams(location.search).get("error") === "account_not_linked"
        ? messageView("You already have an account", "This email already has a coHabit account that signs in with a password. Sign in with your email and password, or choose “Forgot password?” to set a new one.", `<a class="btn" href="/signin">Sign in</a><a class="btn btn-quiet" href="/forgot-password">Forgot password?</a>`)
        : messageView("Sign-in didn't work", "Google sign-in was cancelled or failed. Nothing was changed.", `<button class="btn" type="button" data-action="sign-in">Try again</button><a class="btn btn-quiet" href="/">Go to home page</a>`);
    if (clean === "/landlord") return landlordDashboard();
    if (clean === "/landlord/units/new") return unitForm(null);
    let m = clean.match(/^\/landlord\/units\/([^/]+)\/edit$/);
    if (m) return unitForm(safeDecode(m[1]));
    m = clean.match(/^\/landlord\/units\/([^/]+)$/);
    if (m) return unitPage(safeDecode(m[1]));
    if (clean === "/assistant") return vibeEntry();
    if (clean === "/roommates") return roommatesPage();
    if (clean === "/roommates/for-you") return roommatesPage("for-you");
    if (clean === "/roommates/explore") return roommatesPage("explore");
    if (clean === "/rooms") return roomsPage();
    if (clean === "/requests/rooms") return requestsPage("rooms");
    if (clean === "/requests/people") return requestsPage("people");
    if (clean === "/saved") return savedPage();
    if (clean === "/preferences") return preferencesPage();
    if (clean === "/requests" || clean === "/demo/people" || clean === "/renter") {
      navigate(clean === "/requests" ? "/requests/people" : clean === "/demo/people" ? "/roommates/explore" : RENTER_MOVED[location.hash] || "/roommates", true);
      return null;
    }
    if (clean === "/admin") return adminPage();
    if (clean === "/admin/import") return adminImportPage();
    if (clean === "/admin/survey") return adminSurveyPage();
    m = clean.match(/^\/properties\/([^/]+)$/);
    if (m) {
      const p = sample.find((x) => x.id === safeDecode(m[1]));
      return p ? samplePropertyPage(p) : messageView("Property not found", "This address doesn't match any sample property.", `<a class="btn" href="/sample">Back to sample dashboard</a>`);
    }
    return notFound();
  }

  function safeDecode(s) {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  }

  let renderSeq = 0;
  let pendingFocus = false;
  function showView(view, moveFocus = pendingFocus) {
    const notice = flash
      ? `<div class="notice notice-success" role="status"><span>${esc(flash)}</span><button class="notice-close" type="button" data-action="dismiss-notice" aria-label="Dismiss message">×</button></div>`
      : "";
    flash = null;
    if (!view.page) {
      if (/^\s*<div class="auth-card"/.test(view.html))
        view = { ...view, page: "auth", html: `<div class="ob-page">${obHeader()}${view.html.replace('class="auth-card"', 'class="ob-card gz-auth"')}</div>` };
      else view = { ...view, page: "genz", html: gzFrame(view.html), framed: true };
    }
    if (!view.vibe) {
      vibeOpen = false; // Vibe lives on the Roommates pages; it's closed when you come back to them
      document.body.classList.remove("vibe-open");
    }
    app.innerHTML = notice + view.html;
    if (view.mount) {
      try {
        view.mount();
      } catch (e) {
        console.error(e);
      }
    }
    document.title = `${view.title} · coHabit`;
    if (view.page) document.body.dataset.page = view.page;
    else delete document.body.dataset.page;
    if (view.page !== "auth" && view.page !== "setup" && safeReturn(location.pathname + location.search)) lastPage = location.pathname + location.search;
    app.setAttribute("aria-busy", "false");
    renderAccount();
    if (moveFocus) {
      window.scrollTo(0, 0);
      const h1 = app.querySelector("h1");
      if (h1) h1.focus({ preventScroll: true });
    }
    const target = location.hash.length > 1 && document.getElementById(safeDecode(location.hash.slice(1)));
    if (target) {
      target.scrollIntoView({ block: "start" });
      if (target.tabIndex < 0 && !target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
    }
    pendingFocus = false;
    if (view.framed && isRenter()) api("/api/roommates/requests").then((d) => setRmBadge(d.incoming.length)).catch(() => {});
    if (view.after) view.after();
  }

  async function render(moveFocus) {
    const seq = ++renderSeq;
    pendingFocus = pendingFocus || moveFocus;
    let result;
    try {
      result = route(location.pathname);
    } catch (e) {
      result = errorView(e);
    }
    if (result && typeof result.then === "function") {
      app.setAttribute("aria-busy", "true");
      const t = setTimeout(() => {
        if (seq === renderSeq) app.innerHTML = `<div class="loading" role="status"><span class="spinner" aria-hidden="true"></span>Loading…</div>`;
      }, 150);
      try {
        result = await result;
      } catch (e) {
        result = e instanceof ApiError ? errorView(e) : errorView(new ApiError(0, null));
      }
      clearTimeout(t);
    }
    if (seq !== renderSeq || !result) return; // superseded, or navigated elsewhere
    showView(result);
  }

  function navigate(path, replace) {
    if (path !== location.pathname + location.search + location.hash) history[replace ? "replaceState" : "pushState"](null, "", path);
    render(true);
  }

  // Links inside the site switch views without a full page reload.
  document.addEventListener("click", (e) => {
    const action = e.target.closest("[data-action]");
    if (action) {
      const a = action.dataset.action;
      if (a === "home-menu") return toggleHomeMenu(action);
      if (a === "keep-exploring") return navigate(action.dataset.to || "/");
      if (a === "signup-google") {
        markRenterIntent();
        return signIn(action.dataset.next || "");
      }
      if (a === "ob-pick") return pickObChip(action);
      if (a === "ob-change-area") return changeObArea();
      if (a === "ob-later") return finishLater(action);
      if (a === "ob-back") return obBack(action);
      if (a === "sign-in") signIn(action.dataset.next || (location.pathname === "/" ? "" : location.pathname));
      else if (a === "sign-out") signOut();
      else if (a === "choose-type") chooseType(action.dataset.type, action);
      else if (a === "delete-unit") deleteUnit(action.dataset.id);
      else if (a === "interest-open") {
        const box = interestBox(action.dataset.unit);
        box.innerHTML = interestForm(action.dataset.unit);
        box.querySelector("textarea").focus();
      } else if (a === "interest-cancel") interestBox(action.dataset.unit).innerHTML = interestState(action.dataset.unit);
      else if (a === "interest-withdraw") withdrawInterest(action.dataset.unit);
      else if (a === "interest-remove") removeInterest(action.dataset.id, action);
      else if (a === "reload") render(true);
      else if (a === "dismiss-notice") action.closest(".notice").remove();
      else if (a === "clear-search") clearListingSearch();
      else if (a === "use-location") useMyLocation(action);
      else if (a === "jump-listing") jumpToListing(action.dataset.id);
      else if (a === "clear-location") clearUnitLocation();
      else if (a === "import-preview") previewImportFile(action);
      else if (a === "import-commit") commitImport(action);
      else if (a === "import-rollback") rollbackImport(action.dataset.id);
      else if (a === "toggle-samples") toggleSampleListings(action.dataset.hide === "true");
      else if (a === "pw-toggle") togglePassword(action);
      else if (a === "signup-as") {
        rememberPath(action.dataset.as);
        navigate(`/signup?as=${action.dataset.as}`, true);
      } else if (a === "occupation-pick") pickOccupation(action);
      else if (a === "resend-confirm") resendConfirm(action);
      else if (a === "survey-open") openSurvey();
      else if (a === "survey-close") document.getElementById("survey").close();
      else if (a === "survey-pick") surveyPick(action.dataset.q, action.dataset.v);
      else if (a === "chat-say") {
        if (action.closest(".vibe-sheet")) vibeSheet = "";
        vibeChipFocus = !!action.closest(".vibe-chips");
        sendChat(action.dataset.text);
      } else if (a === "vibe-open") {
        const menuButton = document.querySelector('.rm-acct[aria-expanded="true"]');
        if (menuButton) toggleHomeMenu(menuButton, false);
        if (document.getElementById("vibe")) setVibe(action.id === "rm-vibe-btn" ? !vibeOpen : true);
        else navigate("/assistant");
      } else if (a === "vibe-close") setVibe(false);
      else if (a === "vibe-sheet") {
        vibeSheet = action.dataset.sheet && vibeSheet !== action.dataset.sheet ? action.dataset.sheet : "";
        refreshChat({ scroll: false });
        if (!vibeSheet) document.getElementById(action.dataset.sheet === "info" ? "vibe-info-btn" : "vibe-answers-btn")?.focus();
      } else if (a === "vibe-more") {
        vibeMore = !vibeMore;
        refreshChat({ scroll: false });
      } else if (a === "vibe-retry") {
        const text = vibeError && vibeError.text;
        const input = document.getElementById("chat-input");
        if (input && input.value.trim() === text) input.value = vibeDraft = "";
        if (text) sendChat(text);
      } else if (a === "vibe-reload") {
        vibeLoadError = false;
        refreshChat();
        reloadChat();
      }
      else if (a === "chat-details") openChatDetails(action.dataset.key);
      else if (a === "person-details") openPersonDetails(action.dataset.key);
      else if (a === "connect-open") openConnect(action.dataset.key);
      else if (a === "connect-cancel") document.getElementById("connect").close();
      else if (a === "req-accept") decideRequest(action.dataset.id, "accept");
      else if (a === "req-decline") decideRequest(action.dataset.id, "decline");
      else if (a === "req-withdraw") decideRequest(action.dataset.id, "withdraw");
      else if (a === "messages-open") openMessages(action.dataset.id, action.dataset.name);
      else if (a === "messages-close") document.getElementById("messages").close();
      else if (a === "details-close") document.getElementById("details").close();
      else if (a === "chat-confirm") decideChatAction(action, "confirm");
      else if (a === "chat-dismiss") decideChatAction(action, "dismiss");
      else if (a === "res-save")
        chatRequest(
          "/api/assistant/saved",
          { method: "POST", body: action.dataset.kind === "room" ? { kind: "room", unitId: action.dataset.unit } : { kind: "person", ref: action.dataset.ref, firstName: action.dataset.first } },
          "Saved. You'll find it under Saved."
        ).then((d) => d && reloadChat());
      else if (a === "chat-unsave") chatRequest(`/api/assistant/saved/${encodeURIComponent(action.dataset.id)}`, { method: "DELETE" }, "Removed from saved.").then((d) => d && (document.getElementById("chat-log") ? reloadChat() : render(false)));
      else if (a === "rm-filters") toggleRmFilters(!!action.dataset.close);
      else if (a === "rm-filters-clear") clearRmFilters();
      else if (a === "demo-switch") switchDemo(action);
      else if (a === "demo-save") toggleDemoSave(action);
      else if (a === "person-save") togglePersonSave(action);
      else if (a === "demo-on-map") showOnListingMap(action.dataset.id);
      else if (a === "demo-cleanup") cleanupDemo();
      else if (a === "ai-switch" || a === "ai-resume" || a === "ai-check") aiAdminAction(a, action);
      else if (a === "ai-themes") findThemes(action);
      else if (a === "connect-help") draftIntro(action);
      else if (a === "ai-polish") polishDescription(action);
      else if (a === "ai-undo-description") {
        const box = document.querySelector("#unit-form [name=description]");
        if (box && undoDescription != null) box.value = undoDescription;
        action.hidden = true;
      }
      else if (a === "demo-filters-clear") {
        Object.assign(demoFilters, DEMO_FILTERS0);
        render(false);
      }
      else if (a === "res-relax") relaxResult(action);
      else if (a === "pref-edit") openPrefEditor(action.dataset.field);
      else if (a === "pref-cancel") document.getElementById("pref-editor").close();
      else if (a === "pref-remove") savePref(true);
      else if (a === "chat-strict" || a === "chat-forget") changeAnswer(a === "chat-forget" ? { field: action.dataset.field, forget: true } : { field: action.dataset.field, mustHave: action.dataset.must === "true" });
      else if (a === "chat-clear" && !chatBusy)
        confirmDialog({ title: "Clear this chat?", text: `This deletes your messages and the answers in it. Your saved options and saved profile stay.${chat && chat.demo ? " Demo mode turns off too." : ""}`, confirmLabel: "Clear chat", danger: true }).then(
          (ok) =>
            ok &&
            chatRequest("/api/assistant/clear", { method: "POST", body: {} }, "Chat cleared.").then((d) => {
              if (!d) return;
              vibeMore = false;
              vibeSheet = "";
              vibeError = null;
              reloadChat();
            })
        );
      return;
    }
    const link = e.target.closest("a");
    if (link && link.dataset.path) rememberPath(link.dataset.path);
    if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if ((link.getAttribute("href") || "").startsWith("#")) return; // in-page jumps such as "Skip to content"
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin || link.target || url.pathname.startsWith("/api/")) return;
    e.preventDefault();
    navigate(url.pathname + url.search + url.hash);
  });

  document.addEventListener("submit", (e) => {
    if (e.target.id === "unit-form") {
      e.preventDefault();
      submitUnit(e.target);
    } else if (e.target.id === "prefs-form") {
      e.preventDefault();
      submitPrefs(e.target);
    } else if (e.target.id === "chat-form") {
      e.preventDefault();
      sendChat(e.target.elements.text.value, { typed: true });
    } else if (e.target.id === "connect-form") {
      e.preventDefault();
      sendConnect();
    } else if (e.target.id === "msgs-form") {
      e.preventDefault();
      sendRoommateMessage(e.target);
    } else if (e.target.id === "pref-form") {
      e.preventDefault();
      savePref(false);
    } else if (e.target.id === "ob-basics-form") {
      e.preventDefault();
      submitBasics(e.target);
    } else if (e.target.id === "ob-life-form") {
      e.preventDefault();
      submitLifestyle(e.target);
    } else if (e.target.id === "signin-form") {
      e.preventDefault();
      submitSignIn(e.target);
    } else if (e.target.id === "signup-form") {
      e.preventDefault();
      submitSignUp(e.target);
    } else if (e.target.id === "forgot-form") {
      e.preventDefault();
      submitForgot(e.target);
    } else if (e.target.id === "reset-form") {
      e.preventDefault();
      submitReset(e.target);
    } else if (e.target.id === "survey-form") {
      e.preventDefault();
      sendSurvey();
    } else if (e.target.id === "delete-account-form") {
      e.preventDefault();
      submitDeleteAccount(e.target);
    } else if (e.target.id === "ai-prefs") {
      e.preventDefault();
      describePreferences(e.target);
    } else if (e.target.id === "ai-listings") {
      e.preventDefault();
      describeListings(e.target);
    } else if (e.target.classList.contains("interest-form")) {
      e.preventDefault();
      sendInterest(e.target);
    }
  });

  document.addEventListener("change", (e) => {
    if (e.target.id !== "f-csv_file") return;
    const file = e.target.files && e.target.files[0];
    importCsv = "";
    importFileName = file ? file.name : "";
    const preview = document.getElementById("import-preview");
    if (preview) preview.innerHTML = "";
    if (!file) return;
    if (file.size > 500 * 1024) {
      document.getElementById("e-csv_file").textContent = "That file is over 500 KB. Split it into smaller files.";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      importCsv = String(reader.result || "");
      document.getElementById("e-csv_file").textContent = "";
    };
    reader.onerror = () => (document.getElementById("e-csv_file").textContent = "Couldn't read that file.");
    reader.readAsText(file);
  });

  // Email sharing only makes sense once roommate matching is on.
  document.addEventListener("change", (e) => {
    if (e.target.id !== "f-roommate_visible") return;
    for (const id of ["f-share_email", "f-share_profile"]) {
      const box = document.getElementById(id);
      box.disabled = !e.target.checked;
      if (!e.target.checked) box.checked = false;
    }
  });

  // Sorting and searching lists.
  document.addEventListener("change", (e) => {
    if (e.target.id === "match-sort") {
      matchSort = e.target.value;
      document.getElementById("matches").innerHTML = matchesHtml(lastMatches);
    } else if (e.target.id === "listing-sort") {
      listingSort = e.target.value;
      refreshListings();
    }
  });

  function toggleHomeMenu(button, open = button.getAttribute("aria-expanded") !== "true") {
    const menu = document.getElementById(button.getAttribute("aria-controls") || "h-menu");
    if (!menu) return;
    button.setAttribute("aria-expanded", String(open));
    menu.hidden = !open;
    if (open) menu.querySelector("a, button")?.focus();
  }
  document.addEventListener("click", (e) => {
    const button = document.querySelector('.rm-acct[aria-expanded="true"]');
    if (button && !button.contains(e.target) && !document.getElementById("rm-menu")?.contains(e.target)) toggleHomeMenu(button, false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const button = document.querySelector('[data-action="home-menu"][aria-expanded="true"]');
    if (button) {
      toggleHomeMenu(button, false);
      button.focus();
      return;
    }
    const panel = document.getElementById("vibe");
    if (!vibeOpen || !panel || panel.hidden || document.querySelector("dialog[open]")) return;
    if (vibeWide() && !panel.contains(document.activeElement)) return; // laptops: only from inside the panel
    if (vibeSheet && panel.contains(document.activeElement)) {
      const sheet = vibeSheet;
      vibeSheet = "";
      refreshChat({ scroll: false });
      document.getElementById(sheet === "info" ? "vibe-info-btn" : "vibe-answers-btn")?.focus();
      return;
    }
    setVibe(false);
  });

  // Vibe: phones and laptops lay the panel out differently, and on phones it follows the on-screen keyboard.
  window.matchMedia("(min-width: 1024px)").addEventListener("change", () => {
    vibeInert();
    fitVibe();
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", fitVibe);
    window.visualViewport.addEventListener("scroll", fitVibe);
  }

  // Chat box: Enter sends, Shift+Enter adds a line; the box grows with the text.
  document.addEventListener("keydown", (e) => {
    if (e.target.id !== "chat-input" || e.key !== "Enter" || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    sendChat(e.target.value, { typed: true });
  });
  document.addEventListener("input", (e) => {
    const filters = e.target.form;
    if (filters && filters.id === "demo-filters") return readDemoFilters(filters);
    if (filters && filters.id === "rm-filters") return readRmFilters(filters);
    if (e.target.id === "chat-input") {
      growInput(e.target);
      vibeDraft = e.target.value;
    }
    else if (e.target.id === "survey-comment") syncSurvey();
  });

  // A demo photo that can't load (offline, blocked) is swapped for the drawing, so no broken image shows.
  document.addEventListener(
    "error",
    (e) => {
      const img = e.target;
      if (img instanceof HTMLImageElement && img.dataset.picFallback != null) {
        const box = img.parentElement;
        if (!box) return;
        box.className = img.dataset.picFallback;
        box.removeAttribute("title");
        box.setAttribute("aria-hidden", "true");
        box.textContent = img.dataset.initials || "";
        const chip = box.closest(".rm-pic")?.querySelector(".rm-chip-dark");
        if (chip) chip.textContent = DEMO_PERSON_LABEL;
        return;
      }
      if (img instanceof HTMLImageElement && img.dataset.homePhoto) {
        img.closest(".h-photo")?.classList.add("is-missing");
        return img.remove();
      }
      if (!(img instanceof HTMLImageElement) || !img.dataset.fallback) return;
      const pic = img.closest(".card-pic");
      if (!pic) return;
      pic.className = "card-pic is-art is-demo";
      pic.innerHTML = `<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ART[ART_FOR[img.dataset.fallback] || "house"]}</svg><span class="pic-label">${esc(img.dataset.fallback)} · demo picture</span>`;
    },
    true
  );
  document.getElementById("details").addEventListener("close", (e) => delete e.target.dataset.person);
  for (const id of ["details", "connect", "pref-editor"]) document.getElementById(id).addEventListener("close", restoreDialogFocus);
  document.getElementById("survey").addEventListener("close", surveyClosed);

  window.addEventListener("popstate", () => render(true));

  Promise.all([loadMe(), loadConfig()]).then(() => render(false));
})();
