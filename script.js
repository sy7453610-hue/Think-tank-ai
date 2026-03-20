// ─────────────────────────────────────────────────────────────
// THINKTANK AI — Frontend (API-connected)
// ─────────────────────────────────────────────────────────────

const API = "";
const PAGES = {
  index: "index.html",
  login: "login.html",
  signup: "signup.html",
  dashboard: "dashboard.html",
  chat: "chat.html",
  mentor: "mentor.html",
  mentorPortal: "mentor-portal.html",
};

// ─── Session helpers ─────────────────────────────────────────
function getToken() {
  return localStorage.getItem("thinktank.token") || "";
}
function setToken(token) {
  if (token) localStorage.setItem("thinktank.token", token);
  else localStorage.removeItem("thinktank.token");
}
function getCachedSession() {
  try {
    const raw = localStorage.getItem("thinktank.session");
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function setCachedSession(s) {
  if (s) localStorage.setItem("thinktank.session", JSON.stringify(s));
  else localStorage.removeItem("thinktank.session");
}

// ─── Fetch wrapper ───────────────────────────────────────────
async function apiFetch(path, opts = {}) {
  const token = getToken();
  const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
  if (token) headers["x-session-token"] = token;
  const res = await fetch(`${API}${path}`, { ...opts, headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

// ─── Navigation ──────────────────────────────────────────────
function go(page) {
  const target = PAGES[page] || page;
  window.location.href = target;
}

function redirectByRole(session) {
  const role = session?.role || "student";
  if (role === "mentor") go("mentorPortal");
  else go("dashboard");
}

async function requireSession(allowedRoles) {
  const token = getToken();
  if (!token) { go("login"); return null; }

  try {
    const session = await apiFetch("/api/auth/session");
    setCachedSession(session);

    const role = session?.role || "student";
    if (Array.isArray(allowedRoles) && allowedRoles.length > 0 && !allowedRoles.includes(role)) {
      redirectByRole(session);
      return null;
    }
    const pill = document.getElementById("userPill");
    if (pill) pill.textContent = session.email;
    return session;
  } catch {
    setToken(null);
    setCachedSession(null);
    go("login");
    return null;
  }
}

// ─── Error display ───────────────────────────────────────────
function setLoginError(text) {
  const el = document.getElementById("loginError");
  if (!el) return;
  if (!text) { el.style.display = "none"; el.textContent = ""; return; }
  el.style.display = "block";
  el.textContent = text;
}

function setSignupError(text) {
  const el = document.getElementById("signupError");
  if (!el) return;
  if (!text) { el.style.display = "none"; el.textContent = ""; return; }
  el.style.display = "block";
  el.textContent = text;
}

// ─── Auth ────────────────────────────────────────────────────
async function login() {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const role = document.getElementById("loginRole")?.value || "student";
  setLoginError("");

  if (!email || !email.includes("@")) return setLoginError("Please enter a valid email.");
  if (!password || password.length < 4) return setLoginError("Password must be at least 4 characters.");

  try {
    const data = await apiFetch("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password, role }),
    });
    setToken(data.token);
    setCachedSession({ email: data.email, role: data.role });
    redirectByRole(data);
  } catch (err) {
    setLoginError(err.message);
  }
}

async function signup() {
  const email = (document.getElementById("signupEmail")?.value || "").trim();
  const password = document.getElementById("signupPassword")?.value || "";
  const confirm = document.getElementById("signupConfirm")?.value || "";
  const role = document.getElementById("signupRole")?.value || "student";
  setSignupError("");

  if (!email || !email.includes("@")) return setSignupError("Please enter a valid email.");
  if (!password || password.length < 4) return setSignupError("Password must be at least 4 characters.");
  if (password !== confirm) return setSignupError("Passwords do not match.");

  try {
    const data = await apiFetch("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, password, role }),
    });
    setToken(data.token);
    setCachedSession({ email: data.email, role: data.role });
    redirectByRole(data);
  } catch (err) {
    setSignupError(err.message);
  }
}

function logout() {
  apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
  setToken(null);
  setCachedSession(null);
  setLoginError("");
  go("login");
}

// ─── Chat ────────────────────────────────────────────────────
function appendMessage({ role, text }) {
  const chatBox = document.getElementById("chatBox");
  if (!chatBox) return;

  const wrapper = document.createElement("div");
  wrapper.className = `msg ${role}`;

  const bubble = document.createElement("div");
  bubble.className = "bubble";

  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = role === "user" ? "You" : "THINKTANK AI";

  bubble.textContent = text;

  const inner = document.createElement("div");
  inner.appendChild(meta);
  inner.appendChild(bubble);
  wrapper.appendChild(inner);
  chatBox.appendChild(wrapper);
  chatBox.scrollTop = chatBox.scrollHeight;
}

function showTypingIndicator() {
  const chatBox = document.getElementById("chatBox");
  if (!chatBox) return null;

  const wrapper = document.createElement("div");
  wrapper.className = "msg ai";
  wrapper.id = "typingIndicator";

  const bubble = document.createElement("div");
  bubble.className = "bubble";

  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = "THINKTANK AI";

  bubble.textContent = "Thinking...";
  bubble.style.opacity = "0.6";
  bubble.style.fontStyle = "italic";

  const inner = document.createElement("div");
  inner.appendChild(meta);
  inner.appendChild(bubble);
  wrapper.appendChild(inner);
  chatBox.appendChild(wrapper);
  chatBox.scrollTop = chatBox.scrollHeight;
  return wrapper;
}

function removeTypingIndicator() {
  const el = document.getElementById("typingIndicator");
  if (el) el.remove();
}

async function sendMessage() {
  const input = document.getElementById("userInput");
  const message = (input.value || "").trim();
  if (!message) return;

  appendMessage({ role: "user", text: message });
  input.value = "";
  input.focus();

  const typing = showTypingIndicator();

  try {
    const data = await apiFetch("/api/ai/chat", {
      method: "POST",
      body: JSON.stringify({ message }),
    });
    removeTypingIndicator();
    appendMessage({ role: "ai", text: data.reply });
  } catch (err) {
    removeTypingIndicator();
    appendMessage({ role: "ai", text: "Sorry, something went wrong. Please try again." });
  }
}

async function loadChatIntoUI() {
  const chatBox = document.getElementById("chatBox");
  if (!chatBox) return;
  chatBox.innerHTML = "";

  try {
    const messages = await apiFetch("/api/chat");
    for (const m of messages) appendMessage({ role: m.role, text: m.text });
  } catch {}
}

async function clearChat() {
  try {
    await apiFetch("/api/chat", { method: "DELETE" });
  } catch {}
  const chatBox = document.getElementById("chatBox");
  if (chatBox) chatBox.innerHTML = "";
}

// ─── Dashboard ───────────────────────────────────────────────
async function initDashboard() {
  // Render tasks
  async function renderTasks() {
    const list = document.getElementById("taskList");
    if (!list) return;

    try {
      const tasks = await apiFetch("/api/tasks");
      const done = tasks.filter(t => t.done).length;
      const total = tasks.length;

      const doneEl = document.getElementById("tasksDone");
      const totalEl = document.getElementById("tasksTotal");
      if (doneEl) doneEl.textContent = String(done);
      if (totalEl) totalEl.textContent = String(total);

      list.innerHTML = "";
      if (!tasks.length) {
        const empty = document.createElement("div");
        empty.className = "card-muted";
        empty.textContent = "No tasks yet. Add one above.";
        list.appendChild(empty);
        return;
      }

      for (const t of tasks) {
        const row = document.createElement("div");
        row.className = "row";
        row.style.margin = "8px 0";

        const left = document.createElement("div");
        left.className = "card";
        left.style.padding = "10px 12px";
        left.style.borderRadius = "14px";
        left.style.flex = "1";

        const title = document.createElement("div");
        title.style.fontWeight = "800";
        title.style.opacity = t.done ? "0.75" : "1";
        title.style.textDecoration = t.done ? "line-through" : "none";
        title.textContent = t.text;

        const meta = document.createElement("div");
        meta.className = "card-muted";
        meta.textContent = t.done ? "Completed" : "Pending";

        left.appendChild(title);
        left.appendChild(meta);

        const btn = document.createElement("button");
        btn.className = t.done ? "secondary auto" : "auto";
        btn.textContent = t.done ? "Undo" : "Done";
        btn.type = "button";
        btn.addEventListener("click", async () => {
          try {
            await apiFetch(`/api/tasks/${t.id}`, {
              method: "PATCH",
              body: JSON.stringify({ done: !t.done }),
            });
            renderTasks();
            renderStats();
          } catch {}
        });

        row.appendChild(left);
        row.appendChild(btn);
        list.appendChild(row);
      }
    } catch {}
  }

  // Render stats
  async function renderStats() {
    try {
      const stats = await apiFetch("/api/stats");
      const minsEl = document.getElementById("minutesWeek");
      if (minsEl) minsEl.textContent = String(stats.minutesWeek);

      const streakEl = document.getElementById("streakDays");
      if (streakEl) streakEl.textContent = String(stats.streak);

      const recentEl = document.getElementById("recentActivity");
      if (recentEl) recentEl.textContent = stats.recentActivity || "No activity yet.";

      const doneEl = document.getElementById("tasksDone");
      const totalEl = document.getElementById("tasksTotal");
      if (doneEl) doneEl.textContent = String(stats.tasksDone);
      if (totalEl) totalEl.textContent = String(stats.tasksTotal);
    } catch {}
  }

  // Student profile modal
  function initStudentProfile() {
    const openBtn = document.getElementById("viewStudentProfileBtn");
    const backdrop = document.getElementById("studentProfileBackdrop");
    const closeBtn = document.getElementById("studentProfileCloseBtn");
    if (!openBtn || !backdrop || !closeBtn) return;

    const emailEl = document.getElementById("studentProfileEmail");
    const focusEl = document.getElementById("studentProfileFocus");
    const streakEl = document.getElementById("studentProfileStreak");
    const minutesEl = document.getElementById("studentProfileMinutes");
    const tasksEl = document.getElementById("studentProfileTasks");

    async function openProfile() {
      const session = getCachedSession();
      if (emailEl) emailEl.textContent = session?.email || "—";

      try {
        const stats = await apiFetch("/api/stats");
        if (streakEl) streakEl.textContent = `${stats.streak} day(s)`;
        if (minutesEl) minutesEl.textContent = `${stats.minutesWeek} minute(s)`;
        if (tasksEl) tasksEl.textContent = `${stats.tasksDone}/${stats.tasksTotal}`;
        if (focusEl) focusEl.textContent = "General study";
      } catch {}

      backdrop.classList.add("open");
    }

    function closeProfile() { backdrop.classList.remove("open"); }

    openBtn.addEventListener("click", openProfile);
    closeBtn.addEventListener("click", closeProfile);
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeProfile(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeProfile(); });
  }

  // Add task
  document.getElementById("addTaskBtn")?.addEventListener("click", async () => {
    const input = document.getElementById("newTaskInput");
    const text = (input?.value || "").trim();
    if (!text) return;
    try {
      await apiFetch("/api/tasks", {
        method: "POST",
        body: JSON.stringify({ text }),
      });
      input.value = "";
      renderTasks();
      renderStats();
    } catch {}
  });

  document.getElementById("newTaskInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") document.getElementById("addTaskBtn")?.click();
  });

  // Log minutes
  document.getElementById("logMinutesBtn")?.addEventListener("click", async () => {
    const input = document.getElementById("minutesInput");
    const n = Number((input?.value || "").trim());
    if (!Number.isFinite(n) || n <= 0) return;
    try {
      await apiFetch("/api/stats/log-minutes", {
        method: "POST",
        body: JSON.stringify({ minutes: n }),
      });
      input.value = "";
      renderStats();
    } catch {}
  });

  // Clear tasks
  document.getElementById("clearTasksBtn")?.addEventListener("click", async () => {
    try {
      await apiFetch("/api/tasks", { method: "DELETE" });
      renderTasks();
      renderStats();
    } catch {}
  });

  renderTasks();
  renderStats();
  initStudentProfile();
}

// ─── Chat page init ──────────────────────────────────────────
function parseHashPrompt() {
  try {
    const hash = String(location.hash || "");
    const m = hash.match(/prompt=([^&]+)/i);
    if (!m) return "";
    return decodeURIComponent(m[1]).trim();
  } catch { return ""; }
}

async function initChat() {
  await loadChatIntoUI();

  const input = document.getElementById("userInput");
  const hashPrompt = parseHashPrompt();
  if (input && hashPrompt) input.value = hashPrompt;

  document.getElementById("clearChatBtn")?.addEventListener("click", clearChat);

  const quick = document.getElementById("quickPrompts");
  quick?.addEventListener("click", (e) => {
    const btn = e.target?.closest?.("button[data-prompt]");
    if (!btn) return;
    const p = btn.getAttribute("data-prompt") || "";
    if (input) { input.value = p; input.focus(); }
  });
}

// ─── Mentors page ────────────────────────────────────────────
function initMentors() {
  const mentors = [
    { name: "Rahul", subject: "Math", rating: 4.8, tagline: "Algebra • Calculus • Exam strategy", about: "I help you master steps, not just answers.", specialties: ["Algebra", "Calculus", "Exam strategy"], availability: "Mon–Thu (evenings) • 20-min sessions" },
    { name: "Priya", subject: "Physics", rating: 4.7, tagline: "Circuits • Mechanics • Numericals", about: "We turn concepts into problem-solving patterns.", specialties: ["Circuits", "Mechanics", "Numericals"], availability: "Tue–Sat (mornings) • 30-min sessions" },
    { name: "Aman", subject: "Chemistry", rating: 4.6, tagline: "Reactions • Organic basics • Notes", about: "I simplify tricky reactions and build revision sheets.", specialties: ["Reactions", "Organic basics", "Revision notes"], availability: "Wed–Sun • 25-min sessions" },
    { name: "Neha", subject: "Biology", rating: 4.7, tagline: "Diagrams • Concepts • Quick recall", about: "Learn with diagrams and recall techniques.", specialties: ["Diagrams", "Concepts", "Quick recall"], availability: "Mon, Wed, Fri • 20-min sessions" },
    { name: "Sara", subject: "English", rating: 4.5, tagline: "Writing • Grammar • Comprehension", about: "Strong writing structure, grammar, and comprehension.", specialties: ["Writing", "Grammar", "Comprehension"], availability: "Sat–Sun • 30-min sessions" },
    { name: "Ishan", subject: "Computer", rating: 4.8, tagline: "Basics • Logic • Problem solving", about: "From fundamentals to logic building.", specialties: ["Basics", "Logic", "Problem solving"], availability: "Tue–Thu • 20-min sessions" },
  ];

  const grid = document.getElementById("mentorGrid");
  const filter = document.getElementById("mentorFilter");
  const msg = document.getElementById("mentorMsg");
  const backdrop = document.getElementById("mentorModalBackdrop");
  const closeBtn = document.getElementById("mentorModalCloseBtn");
  const cancelBtn = document.getElementById("cancelMentorRequestBtn");
  const sendBtn = document.getElementById("sendMentorRequestBtn");
  const title = document.getElementById("mentorModalTitle");
  const sub = document.getElementById("mentorModalSub");
  const textArea = document.getElementById("mentorMessage");

  const profileBackdrop = document.getElementById("mentorProfileBackdrop");
  const profileCloseBtn = document.getElementById("mentorProfileCloseBtn");
  const profileTitle = document.getElementById("mentorProfileTitle");
  const profileSub = document.getElementById("mentorProfileSub");
  const profileAbout = document.getElementById("mentorProfileAbout");
  const profileSpecialties = document.getElementById("mentorProfileSpecialties");
  const profileAvailability = document.getElementById("mentorProfileAvailability");

  if (!grid || !filter || !backdrop || !closeBtn || !cancelBtn || !sendBtn || !title || !sub || !textArea) return;

  let selected = null;

  function openModal(m) {
    selected = m;
    title.textContent = `Connect with ${m.name}`;
    sub.textContent = `${m.subject} • Rating ${m.rating} • ${m.tagline}`;
    textArea.value = `Hi ${m.name}, I need help with ${m.subject}. Can you explain with an example?`;
    backdrop.classList.add("open");
    setTimeout(() => textArea.focus(), 0);
  }

  function closeModal() { backdrop.classList.remove("open"); selected = null; }

  function openProfileModal(m) {
    if (profileTitle) profileTitle.textContent = `Mentor: ${m.name}`;
    if (profileSub) profileSub.textContent = `${m.subject} • Rating ${m.rating}`;
    if (profileAbout) profileAbout.textContent = m.about || "";
    if (profileAvailability) profileAvailability.textContent = m.availability || "";
    if (profileSpecialties) {
      profileSpecialties.innerHTML = "";
      for (const s of (m.specialties || [])) {
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.textContent = s;
        profileSpecialties.appendChild(chip);
      }
    }
    profileBackdrop?.classList.add("open");
  }

  function closeProfileModal() { profileBackdrop?.classList.remove("open"); }

  function render() {
    const chosen = String(filter.value || "All");
    const items = mentors.filter(m => chosen === "All" || m.subject === chosen);
    grid.innerHTML = "";

    for (const m of items) {
      const card = document.createElement("div");
      card.className = "mentor-card";

      const head = document.createElement("div");
      head.className = "mentor-head";

      const left = document.createElement("div");
      const name = document.createElement("div");
      name.className = "mentor-name";
      name.textContent = m.name;
      const subline = document.createElement("div");
      subline.className = "mentor-sub";
      subline.textContent = m.subject;
      left.appendChild(name);
      left.appendChild(subline);

      const rating = document.createElement("div");
      rating.className = "rating";
      rating.textContent = `★ ${m.rating}`;

      head.appendChild(left);
      head.appendChild(rating);

      const tag = document.createElement("div");
      tag.className = "card-muted";
      tag.textContent = m.tagline;

      const actions = document.createElement("div");
      actions.className = "row";
      actions.style.marginTop = "6px";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Connect";
      btn.className = "grow2";
      btn.addEventListener("click", () => openModal(m));

      const profileBtn = document.createElement("button");
      profileBtn.type = "button";
      profileBtn.textContent = "View profile";
      profileBtn.className = "secondary auto";
      profileBtn.addEventListener("click", () => openProfileModal(m));

      const view = document.createElement("button");
      view.type = "button";
      view.textContent = "Ask AI first";
      view.className = "secondary auto";
      view.addEventListener("click", () => {
        location.href = `chat.html#prompt=${encodeURIComponent(`I'm studying ${m.subject}. Give me a simple explanation + 3 questions.`)}`;
      });

      actions.appendChild(btn);
      actions.appendChild(profileBtn);
      actions.appendChild(view);

      card.appendChild(head);
      card.appendChild(tag);
      card.appendChild(actions);
      grid.appendChild(card);
    }

    if (msg) msg.textContent = items.length ? "Select a mentor to start a connection request." : "No mentors found for this subject.";
  }

  // support mentor.html#focus=Math
  try {
    const hash = String(location.hash || "");
    const m = hash.match(/focus=([^&]+)/i);
    if (m) {
      const subject = decodeURIComponent(m[1]);
      const option = Array.from(filter.options).find(o => o.value.toLowerCase() === String(subject).toLowerCase());
      if (option) filter.value = option.value;
    }
  } catch {}

  filter.addEventListener("change", render);
  closeBtn.addEventListener("click", closeModal);
  cancelBtn.addEventListener("click", closeModal);
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeModal(); });
  profileCloseBtn?.addEventListener("click", closeProfileModal);
  profileBackdrop?.addEventListener("click", (e) => { if (e.target === profileBackdrop) closeProfileModal(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { closeModal(); closeProfileModal(); }
  });

  sendBtn.addEventListener("click", async () => {
    if (!selected) return closeModal();
    const note = (textArea.value || "").trim();
    try {
      await apiFetch("/api/mentors/requests", {
        method: "POST",
        body: JSON.stringify({
          mentorName: selected.name,
          subject: selected.subject,
          message: note || `Requesting help with ${selected.subject}`,
        }),
      });
      if (msg) msg.textContent = `Request sent to ${selected.name} (${selected.subject}). They'll connect soon.`;
    } catch {}
    closeModal();
  });

  render();
}

// ─── Mentor portal ───────────────────────────────────────────
async function initMentorPortal() {
  const list = document.getElementById("mentorRequestsList");
  const refreshBtn = document.getElementById("refreshRequestsBtn");
  if (!list) return;

  async function render() {
    list.innerHTML = "";

    try {
      const pending = await apiFetch("/api/mentors/requests");

      if (!pending.length) {
        const empty = document.createElement("div");
        empty.className = "card-muted";
        empty.textContent = "No pending requests right now.";
        empty.style.gridColumn = "1 / -1";
        list.appendChild(empty);
        return;
      }

      for (const r of pending) {
        const card = document.createElement("div");
        card.className = "card";
        card.style.margin = "0";

        const head = document.createElement("div");
        head.className = "card-header";
        head.style.marginBottom = "8px";

        const left = document.createElement("div");
        const t = document.createElement("div");
        t.className = "card-title";
        t.textContent = r.mentorName;

        const sub = document.createElement("div");
        sub.className = "card-muted";
        sub.style.marginTop = "4px";
        sub.textContent = `Subject: ${r.subject || "—"} • From: ${r.fromEmail || "student"}`;

        left.appendChild(t);
        left.appendChild(sub);
        head.appendChild(left);

        const at = document.createElement("div");
        at.className = "card-muted";
        at.style.whiteSpace = "nowrap";
        at.textContent = r.at ? new Date(r.at).toLocaleString() : "";
        head.appendChild(at);

        const msgEl = document.createElement("div");
        msgEl.className = "card-muted";
        msgEl.style.marginTop = "10px";
        msgEl.style.whiteSpace = "pre-wrap";
        msgEl.textContent = r.message || "";

        const actions = document.createElement("div");
        actions.className = "row";
        actions.style.marginTop = "12px";

        const autoBtn = document.createElement("button");
        autoBtn.className = "grow2 auto";
        autoBtn.type = "button";
        autoBtn.textContent = "Auto reply";
        autoBtn.addEventListener("click", async () => {
          try {
            await apiFetch(`/api/mentors/requests/${r.id}`, {
              method: "PATCH",
              body: JSON.stringify({ responseText: "Thank you for reaching out! I'll connect with you shortly." }),
            });
            render();
          } catch {}
        });

        const doneBtn = document.createElement("button");
        doneBtn.className = "secondary auto";
        doneBtn.type = "button";
        doneBtn.textContent = "Mark done";
        doneBtn.addEventListener("click", async () => {
          try {
            await apiFetch(`/api/mentors/requests/${r.id}`, {
              method: "PATCH",
              body: JSON.stringify({ responseText: "" }),
            });
            render();
          } catch {}
        });

        actions.appendChild(autoBtn);
        actions.appendChild(doneBtn);

        card.appendChild(head);
        card.appendChild(msgEl);
        card.appendChild(actions);
        list.appendChild(card);
      }
    } catch {}
  }

  if (refreshBtn) refreshBtn.addEventListener("click", render);
  render();
}

// ─── Bootstrap ───────────────────────────────────────────────
(async function bootstrap() {
  // LOGIN page
  document.getElementById("loginBtn")?.addEventListener("click", login);
  document.getElementById("goSignupBtn")?.addEventListener("click", () => {
    setLoginError("");
    go("signup");
  });
  document.getElementById("password")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") login();
  });

  // SIGNUP page
  document.getElementById("signupBtn")?.addEventListener("click", signup);
  document.getElementById("goLoginBtn")?.addEventListener("click", () => {
    setSignupError("");
    go("login");
  });
  document.getElementById("signupConfirm")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") signup();
  });

  // Logout button
  document.getElementById("logoutBtn")?.addEventListener("click", logout);

  // Chat input
  document.getElementById("userInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  // Route guards
  const page = (location.pathname.split("/").pop() || "").toLowerCase();

  if (page === "" || page === PAGES.index) {
    const token = getToken();
    if (!token) return; // Show the welcome page
    try {
      const s = await apiFetch("/api/auth/session");
      setCachedSession(s);
      redirectByRole(s);
    } catch {
      setToken(null);
      // Stay on welcome page
    }
    return;
  }

  if (page === PAGES.login || page === PAGES.signup) return;

  if ([PAGES.dashboard, PAGES.chat, PAGES.mentor].includes(page)) {
    const s = await requireSession(["student"]);
    if (!s) return;
  }
  if ([PAGES.mentorPortal].includes(page)) {
    const s = await requireSession(["mentor"]);
    if (!s) return;
  }

  if (page === PAGES.dashboard) initDashboard();
  if (page === PAGES.chat) initChat();
  if (page === PAGES.mentor) initMentors();
  if (page === PAGES.mentorPortal) initMentorPortal();
})();