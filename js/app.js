import { api, DEFAULT_DEPARTMENTS } from "./api.js";

let currentUser = null;
let allUsers = [];
let departments = DEFAULT_DEPARTMENTS;
let selectedDeptId = null;
let generalAnns = [];
let deptAnns = [];
let chairmanData = { title: "", body: "" };
let chatGroups = [];
let activeGroupId = null;
let activeMessages = [];
let unsubs = [];
let deptAnnUnsub = null;
let chatMsgsUnsub = null;
let lastSeenInterval = null;
let currentImageData = "";

const deptNameOf = (id) => (departments.find(d => d.id === id)?.name || id || "-");
const roleLabel = (r) => ({
  super_admin: "الإدارة العليا",
  hr: "الموارد البشرية HR",
  dept_manager: "مدير إدارة",
  employee: "موظف"
}[r] || "موظف");

function escapeHtml(str = "") {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function formatTs(ts) {
  if (!ts?.toDate) return "غير مسجل";
  return ts.toDate().toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" });
}

window.closeModal = (id) => document.getElementById(id).classList.add("hidden");

// ==================== تسجيل الدخول وإنشاء حساب ====================
const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const authError = document.getElementById("authError");

document.getElementById("tabLogin").onclick = () => {
  loginForm.classList.remove("hidden"); registerForm.classList.add("hidden");
  document.getElementById("tabLogin").className = "flex-1 py-2 text-sm font-bold rounded-lg bg-brand-navy text-white";
  document.getElementById("tabRegister").className = "flex-1 py-2 text-sm font-bold rounded-lg text-gray-600";
};
document.getElementById("tabRegister").onclick = () => {
  registerForm.classList.remove("hidden"); loginForm.classList.add("hidden");
  document.getElementById("tabRegister").className = "flex-1 py-2 text-sm font-bold rounded-lg bg-brand-navy text-white";
  document.getElementById("tabLogin").className = "flex-1 py-2 text-sm font-bold rounded-lg text-gray-600";
};

loginForm.onsubmit = async (e) => {
  e.preventDefault(); authError.classList.add("hidden");
  try {
    await api.login(document.getElementById("loginEmail").value.trim(), document.getElementById("loginPassword").value);
  } catch { authError.textContent = "بيانات الدخول غير صحيحة."; authError.classList.remove("hidden"); }
};

registerForm.onsubmit = async (e) => {
  e.preventDefault(); authError.classList.add("hidden");
  try {
    await api.register({
      name: document.getElementById("regName").value.trim(),
      departmentId: document.getElementById("regDept").value,
      grade: document.getElementById("regGrade").value.trim(),
      email: document.getElementById("regEmail").value.trim(),
      password: document.getElementById("regPassword").value
    });
  } catch { authError.textContent = "تعذر إنشاء الحساب (ربما البريد مستخدم بالفعل)."; authError.classList.remove("hidden"); }
};

document.getElementById("logoutBtn").onclick = () => api.logout();

// ==================== التنقل بين الأقسام ====================
document.querySelectorAll(".nav-btn").forEach(btn => {
  btn.onclick = () => {
    const target = btn.dataset.nav;
    ["home", "chat", "departments", "complaints", "users"].forEach(v => document.getElementById(`view-${v}`).classList.add("hidden"));
    document.getElementById(`view-${target}`).classList.remove("hidden");
    document.querySelectorAll(".nav-btn").forEach(b => b.className = "nav-btn px-3.5 py-1.5 rounded-lg hover:bg-white/15");
    btn.className = "nav-btn px-3.5 py-1.5 rounded-lg bg-white text-brand-navy";
    if (target === "users") renderUsersTable();
  };
});

// ==================== متابعة حالة الدخول ====================
api.onAuthChange(async (user) => {
  unsubs.forEach(u => u && u()); unsubs = [];
  if (deptAnnUnsub) { deptAnnUnsub(); deptAnnUnsub = null; }
  if (chatMsgsUnsub) { chatMsgsUnsub(); chatMsgsUnsub = null; }
  if (lastSeenInterval) { clearInterval(lastSeenInterval); lastSeenInterval = null; }

  if (!user) {
    currentUser = null;
    activeGroupId = null;
    document.getElementById("portalSection").classList.add("hidden-view");
    document.getElementById("authSection").classList.remove("hidden-view");
    document.getElementById("loadingScreen").classList.add("hidden-view");
    return;
  }

  currentUser = (await api.getUserProfile(user.uid)) || { uid: user.uid, name: user.email, departmentId: "it", grade: "-", role: "employee" };
  const isSuper = currentUser.role === "super_admin";
  const canPostGeneral = isSuper || currentUser.role === "hr";

  // تحديث آخر دخول فوراً وكل دقيقتين
  api.updateLastSeen(currentUser.uid);
  lastSeenInterval = setInterval(() => api.updateLastSeen(currentUser.uid), 120000);

  document.getElementById("headerUserMeta").textContent = `${currentUser.name} • ${roleLabel(currentUser.role)} • ${deptNameOf(currentUser.departmentId)}`;
  document.getElementById("navUsersBtn").classList.toggle("hidden", !isSuper);
  document.getElementById("editChairmanBtn").classList.toggle("hidden", !isSuper);
  document.getElementById("addLinkBtn").classList.toggle("hidden", !canPostGeneral);
  document.getElementById("addGeneralAnnBtn").classList.toggle("hidden", !canPostGeneral);
  document.getElementById("addEventBtn").classList.toggle("hidden", !canPostGeneral);

  document.getElementById("authSection").classList.add("hidden-view");
  document.getElementById("portalSection").classList.remove("hidden-view");
  document.getElementById("loadingScreen").classList.add("hidden-view");

  startListeners();
});

function startListeners() {
  const canPostGeneral = currentUser.role === "super_admin" || currentUser.role === "hr";

  unsubs.push(api.listenAllUsers((users) => {
    allUsers = users;
    if (!document.getElementById("view-users").classList.contains("hidden")) renderUsersTable();
  }));

  unsubs.push(api.listenChairmanMessage((data) => {
    chairmanData = data;
    document.getElementById("chairmanTitle").textContent = data.title;
    document.getElementById("chairmanExcerpt").textContent = data.body;
  }));

  unsubs.push(api.listenQuickLinks((links) => {
    const grid = document.getElementById("quickLinksGrid");
    if (!links.length) { grid.innerHTML = `<p class="text-xs text-gray-400 col-span-full">لم تتم إضافة روابط سريعة بعد.</p>`; return; }
    grid.innerHTML = links.map(l => `
      <div class="relative group border border-brand-border rounded-xl p-3 hover:border-brand-navy hover:bg-brand-light transition flex items-center justify-between gap-2">
        <a href="${escapeHtml(l.url)}" target="_blank" class="text-sm font-bold text-brand-navy truncate flex-1">🌐 ${escapeHtml(l.title)}</a>
        ${canPostGeneral ? `<button onclick="window.delLink('${l.id}')" class="text-xs text-red-500 font-bold opacity-70 hover:opacity-100">&times;</button>` : ''}
      </div>
    `).join("");
  }));

  unsubs.push(api.listenEvents((events) => {
    const box = document.getElementById("eventsList");
    if (!events.length) { box.innerHTML = `<p class="text-xs text-gray-400">لا توجد فعاليات قادمة حالياً.</p>`; return; }
    box.innerHTML = events.map(ev => `
      <div class="flex items-center justify-between gap-3 p-3 rounded-xl bg-brand-light border border-brand-border">
        <div>
          <p class="text-sm font-bold text-brand-navy">${escapeHtml(ev.title)}</p>
          <p class="text-xs text-gray-500">${escapeHtml(ev.date)} — ${escapeHtml(ev.time)}</p>
        </div>
        ${canPostGeneral ? `<button onclick="window.delEvent('${ev.id}')" class="text-xs text-red-500 font-bold">حذف</button>` : ''}
      </div>
    `).join("");
  }));

  unsubs.push(api.listenDepartments((deps) => {
    departments = deps;
    renderDepartmentsGrid();
    if (selectedDeptId) openDepartment(selectedDeptId);
  }));

  unsubs.push(api.listenGeneralAnnouncements((items) => {
    generalAnns = sortAnns(items);
    renderAnnsList("generalAnnouncementsList", generalAnns, canPostGeneral);
  }));

  unsubs.push(api.listenComplaints(currentUser, renderComplaints));
  unsubs.push(api.listenChatGroups(currentUser, (groups) => {
    chatGroups = groups;
    renderChatGroups();
    if (activeGroupId) {
      const g = chatGroups.find(x => x.id === activeGroupId);
      if (g) {
        document.getElementById("activeGroupName").textContent = g.name;
        document.getElementById("activeGroupMembersCount").textContent = `${(g.members || []).length} عضو في الجروب`;
      } else {
        activeGroupId = null;
        document.getElementById("chatActiveBox").classList.add("hidden");
        document.getElementById("chatEmptyState").classList.remove("hidden");
      }
    }
  }));
}

// ==================== المحادثات والجروبات ====================
function renderChatGroups() {
  const list = document.getElementById("chatGroupsList");
  if (!chatGroups.length) {
    list.innerHTML = `<p class="p-6 text-center text-xs text-gray-400">لا توجد محادثات بعد. اضغط "+ جروب جديد" للبدء.</p>`;
    return;
  }
  list.innerHTML = chatGroups.map(g => `
    <div onclick="window.openChatGroup('${g.id}')" class="p-3.5 cursor-pointer hover:bg-brand-light transition ${activeGroupId === g.id ? 'bg-brand-sky/15 border-r-4 border-brand-navy' : ''}">
      <div class="flex justify-between items-center mb-1">
        <h4 class="font-extrabold text-sm text-brand-navy truncate">${escapeHtml(g.name)}</h4>
        <span class="text-[11px] text-gray-400">${(g.members || []).length} عضو</span>
      </div>
      <p class="text-xs text-gray-500 truncate">${escapeHtml(g.lastMessage || '')}</p>
    </div>
  `).join("");
}

window.openChatGroup = (groupId) => {
  activeGroupId = groupId;
  const g = chatGroups.find(x => x.id === groupId);
  if (!g) return;

  renderChatGroups();
  document.getElementById("chatEmptyState").classList.add("hidden");
  document.getElementById("chatActiveBox").classList.remove("hidden");
  document.getElementById("activeGroupName").textContent = g.name;
  document.getElementById("activeGroupMembersCount").textContent = `${(g.members || []).length} عضو في الجروب`;

  const canDel = currentUser.role === "super_admin" || g.createdBy === currentUser.uid;
  document.getElementById("deleteGroupBtn").classList.toggle("hidden", !canDel);

  if (chatMsgsUnsub) chatMsgsUnsub();
  chatMsgsUnsub = api.listenGroupMessages(groupId, (msgs) => {
    activeMessages = msgs;
    renderChatMessages();

    // تسجيل المشاهدة تلقائياً بمجرد فتح الجروب وظهور الرسالة
    msgs.forEach(m => {
      if (!m.seenBy || !m.seenBy[currentUser.uid]) {
        api.markMessageSeen(groupId, m.id, currentUser);
      }
    });
  });
};

function renderChatMessages() {
  const box = document.getElementById("chatMessagesList");
  const isManagerOrAdmin = ["super_admin", "hr", "dept_manager"].includes(currentUser.role);

  if (!activeMessages.length) {
    box.innerHTML = `<p class="text-center text-xs text-gray-400 mt-10">ابدأ المحادثة بكتابة أول رسالة...</p>`;
    return;
  }

  box.innerHTML = activeMessages.map(m => {
    const isMe = m.senderId === currentUser.uid;
    const seenCount = Object.keys(m.seenBy || {}).length;
    const canSeeReport = isManagerOrAdmin || isMe;
    const timeStr = m.createdAt?.toDate ? m.createdAt.toDate().toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" }) : "الآن";

    return `
      <div class="flex flex-col ${isMe ? 'items-start' : 'items-end'}">
        <div class="max-w-[80%] rounded-2xl px-4 py-2.5 shadow-sm ${isMe ? 'bg-brand-navy text-white' : 'bg-white border border-brand-border text-brand-dark'}">
          <div class="flex items-center justify-between gap-3 mb-1">
            <span class="text-[11px] font-bold ${isMe ? 'text-brand-sky' : 'text-brand-steel'}">${escapeHtml(m.senderName)} (${escapeHtml(deptNameOf(m.senderDept))})</span>
          </div>
          <p class="text-sm whitespace-pre-line leading-relaxed">${escapeHtml(m.text)}</p>
          <div class="mt-1.5 flex items-center justify-between gap-3 text-[10px] ${isMe ? 'text-white/70' : 'text-gray-400'}">
            <span>${timeStr}</span>
            ${canSeeReport ? `<button onclick="window.openMsgReport('${m.id}')" class="underline font-bold ${isMe ? 'text-brand-mint' : 'text-brand-navy'}">تقرير المشاهدة (${seenCount})</button>` : ''}
          </div>
        </div>
      </div>
    `;
  }).join("");
  box.scrollTop = box.scrollHeight;
}

document.getElementById("chatSendForm").onsubmit = async (e) => {
  e.preventDefault();
  if (!activeGroupId) return;
  const input = document.getElementById("chatMsgInput");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  await api.sendChatMessage(activeGroupId, currentUser, text);
};

document.getElementById("deleteGroupBtn").onclick = async () => {
  if (!activeGroupId || !confirm("هل أنت متأكد من حذف هذا الجروب؟")) return;
  await api.deleteChatGroup(activeGroupId);
  activeGroupId = null;
};

// إنشاء جروب جديد + تحديد إدارة كاملة بضغطة زر
function fillDeptSelect(selectId) {
  document.getElementById(selectId).innerHTML = departments.map(d => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join("");
}

function renderMemberCheckboxes(containerId, excludeUids = []) {
  const list = allUsers.filter(u => !excludeUids.includes(u.uid));
  document.getElementById(containerId).innerHTML = list.length
    ? list.map(u => `
      <label class="flex items-center justify-between p-2 rounded-lg hover:bg-gray-50 cursor-pointer text-xs">
        <span class="flex items-center gap-2">
          <input type="checkbox" value="${u.uid}" data-dept="${u.departmentId || ''}" class="member-cb w-4 h-4 accent-brand-navy" />
          <strong class="text-brand-dark">${escapeHtml(u.name)}</strong>
        </span>
        <span class="text-gray-400">${escapeHtml(deptNameOf(u.departmentId))}</span>
      </label>
    `).join("")
    : `<p class="text-xs text-gray-400 text-center py-3">كل الموظفين موجودون بالفعل.</p>`;
}

document.getElementById("openCreateGroupBtn").onclick = () => {
  document.getElementById("createGroupForm").reset();
  fillDeptSelect("quickAddDeptSelect");
  renderMemberCheckboxes("groupMembersCheckboxes", [currentUser.uid]);
  document.getElementById("createGroupModal").classList.remove("hidden");
};

document.getElementById("quickAddDeptBtn").onclick = () => {
  const deptId = document.getElementById("quickAddDeptSelect").value;
  document.querySelectorAll("#groupMembersCheckboxes .member-cb").forEach(cb => {
    if (cb.dataset.dept === deptId) cb.checked = true;
  });
};

document.getElementById("createGroupForm").onsubmit = async (e) => {
  e.preventDefault();
  const name = document.getElementById("newGroupName").value.trim();
  const selected = Array.from(document.querySelectorAll("#groupMembersCheckboxes .member-cb:checked")).map(cb => cb.value);
  const members = Array.from(new Set([currentUser.uid, ...selected]));
  await api.createChatGroup({ name, createdBy: currentUser.uid, createdByName: currentUser.name, members });
  window.closeModal("createGroupModal");
};

// إضافة أعضاء / إدارة لجروب قائم
document.getElementById("openAddMembersBtn").onclick = () => {
  const g = chatGroups.find(x => x.id === activeGroupId);
  if (!g) return;
  fillDeptSelect("addMemberDeptSelect");
  renderMemberCheckboxes("addMembersCheckboxes", g.members || []);
  document.getElementById("addMembersModal").classList.remove("hidden");
};

document.getElementById("addMemberDeptBtn").onclick = () => {
  const deptId = document.getElementById("addMemberDeptSelect").value;
  document.querySelectorAll("#addMembersCheckboxes .member-cb").forEach(cb => {
    if (cb.dataset.dept === deptId) cb.checked = true;
  });
};

document.getElementById("saveNewMembersBtn").onclick = async () => {
  const selected = Array.from(document.querySelectorAll("#addMembersCheckboxes .member-cb:checked")).map(cb => cb.value);
  if (!selected.length) return window.closeModal("addMembersModal");
  await api.addMembersToGroup(activeGroupId, selected);
  window.closeModal("addMembersModal");
};

// تقرير حالة الرسالة (شاف / وصلتله / لسه ما دخلش)
window.openMsgReport = (msgId) => {
  const msg = activeMessages.find(m => m.id === msgId);
  const group = chatGroups.find(g => g.id === activeGroupId);
  if (!msg || !group) return;

  const seenMap = msg.seenBy || {};
  const msgSec = msg.createdAt?.seconds || 0;
  const seenList = [], deliveredList = [], offlineList = [];

  (group.members || []).forEach(uid => {
    const u = allUsers.find(x => x.uid === uid) || { uid, name: "موظف", departmentId: "-" };
    if (seenMap[uid]) {
      seenList.push({ ...u, seenAt: seenMap[uid].at || "-" });
    } else if (u.lastSeen?.seconds && u.lastSeen.seconds >= msgSec) {
      deliveredList.push(u);
    } else {
      offlineList.push(u);
    }
  });

  document.getElementById("msgReportContent").innerHTML = `
    <div>
      <h4 class="font-extrabold text-brand-mint mb-2">✓ تمت المشاهدة (${seenList.length})</h4>
      <div class="space-y-1.5">
        ${seenList.length ? seenList.map(u => `<div class="p-2.5 rounded-xl bg-green-50 flex justify-between text-xs"><strong>${escapeHtml(u.name)} (${escapeHtml(deptNameOf(u.departmentId))})</strong><span class="text-gray-600">${escapeHtml(u.seenAt)}</span></div>`).join("") : '<p class="text-xs text-gray-400">لا أحد بعد</p>'}
      </div>
    </div>
    <div>
      <h4 class="font-extrabold text-brand-steel mb-2">📩 وصلت ولم تُقرأ (${deliveredList.length})</h4>
      <div class="space-y-1.5">
        ${deliveredList.length ? deliveredList.map(u => `<div class="p-2.5 rounded-xl bg-blue-50 flex justify-between text-xs"><strong>${escapeHtml(u.name)} (${escapeHtml(deptNameOf(u.departmentId))})</strong><span class="text-gray-500">آخر دخول: ${formatTs(u.lastSeen)}</span></div>`).join("") : '<p class="text-xs text-gray-400">لا يوجد</p>'}
      </div>
    </div>
    <div>
      <h4 class="font-extrabold text-amber-700 mb-2">⏳ لم تصل بعد / لم يدخل البوابة (${offlineList.length})</h4>
      <div class="space-y-1.5">
        ${offlineList.length ? offlineList.map(u => `<div class="p-2.5 rounded-xl bg-amber-50 flex justify-between text-xs"><strong>${escapeHtml(u.name)} (${escapeHtml(deptNameOf(u.departmentId))})</strong><span class="text-gray-500">آخر دخول: ${formatTs(u.lastSeen)}</span></div>`).join("") : '<p class="text-xs text-gray-400">لا يوجد</p>'}
      </div>
    </div>
  `;
  document.getElementById("msgReportModal").classList.remove("hidden");
};

// ==================== التعاميم والإدارات ====================
function sortAnns(items) {
  return [...items].sort((a, b) => ((b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)) || ((b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)));
}

function renderAnnsList(containerId, items, canManage) {
  const el = document.getElementById(containerId);
  if (!items.length) { el.innerHTML = `<div class="bg-white p-8 rounded-2xl border border-brand-border text-center text-sm text-gray-400">لا توجد تعليمات حالياً.</div>`; return; }

  el.innerHTML = items.map(item => {
    const readBy = item.readBy || [];
    const hasRead = readBy.includes(currentUser.uid);
    const dateStr = item.createdAt?.toDate ? item.createdAt.toDate().toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }) : "الآن";
    return `
      <article class="bg-white rounded-2xl p-5 border ${item.pinned ? 'border-brand-navy ring-1 ring-brand-navy/20' : 'border-brand-border'} shadow-sm">
        <div class="flex flex-wrap justify-between items-start gap-2 mb-2">
          <div class="flex items-center gap-2">
            ${item.pinned ? '<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-brand-navy text-white">مثبت</span>' : ''}
            <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-brand-sky/20 text-brand-navy">${escapeHtml(item.category || 'تعميم')}</span>
            <span class="text-xs text-gray-400">${dateStr}</span>
          </div>
          ${canManage ? `
            <div class="flex gap-2 text-xs font-bold">
              <button onclick="window.editAnn('${item.id}', '${item.scope}')" class="px-2.5 py-1 rounded-lg bg-brand-sky/20 text-brand-navy">تعديل</button>
              <button onclick="window.delAnn('${item.id}')" class="px-2.5 py-1 rounded-lg bg-red-50 text-red-600">حذف</button>
            </div>` : ''}
        </div>
        <h3 class="text-base font-extrabold text-brand-navy mb-1.5">${escapeHtml(item.title)}</h3>
        <p class="text-sm text-gray-700 leading-relaxed whitespace-pre-line mb-3">${escapeHtml(item.content)}</p>
        ${item.imageUrl ? `<img src="${item.imageUrl}" class="w-full max-h-80 object-contain rounded-xl border mb-3 bg-gray-50 cursor-pointer" onclick="window.open(this.src,'_blank')" />` : ''}
        <div class="pt-3 border-t flex flex-wrap justify-between items-center gap-2 text-xs">
          <span class="text-gray-500">بواسطة: <strong class="text-brand-dark">${escapeHtml(item.authorName || 'الإدارة')}</strong></span>
          <div class="flex items-center gap-2">
            ${canManage ? `<button onclick="window.showReaders('${item.id}', '${item.scope}')" class="px-3 py-1 rounded-lg bg-brand-light border border-brand-border font-bold text-brand-steel hover:bg-gray-100">عرض المطلعون (${readBy.length})</button>` : ''}
            <button onclick="window.ackAnn('${item.id}')" ${hasRead ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl font-bold ${hasRead ? 'bg-brand-mint/20 text-brand-dark' : 'bg-brand-steel hover:bg-brand-navy text-white'}">
              ${hasRead ? 'تم الاطلاع ✓' : 'تأكيد الاطلاع'}
            </button>
          </div>
        </div>
      </article>
    `;
  }).join("");
}

function renderDepartmentsGrid() {
  document.getElementById("departmentsGrid").innerHTML = departments.map(d => {
    const isMyDept = currentUser.departmentId === d.id;
    return `
      <div onclick="window.openDept('${d.id}')" class="cursor-pointer bg-white p-5 rounded-2xl border ${selectedDeptId === d.id ? 'border-brand-navy ring-2 ring-brand-navy/20' : 'border-brand-border'} hover:shadow-md transition">
        <div class="flex items-center justify-between mb-2">
          <h3 class="font-extrabold text-brand-navy">${escapeHtml(d.name)}</h3>
          ${isMyDept ? '<span class="text-xs font-bold bg-brand-mint/20 text-brand-dark px-2 py-0.5 rounded-full">إدارتك</span>' : ''}
        </div>
        <p class="text-xs text-gray-500 line-clamp-2">${escapeHtml(d.publicMessage || '')}</p>
      </div>
    `;
  }).join("");
}

window.openDept = openDepartment;
function openDepartment(deptId) {
  selectedDeptId = deptId;
  renderDepartmentsGrid();
  const dept = departments.find(d => d.id === deptId);
  if (!dept) return;

  const canPostGeneral = currentUser.role === "super_admin" || currentUser.role === "hr";
  const isMyDept = currentUser.departmentId === deptId;
  const isMyDeptManager = currentUser.role === "dept_manager" && isMyDept;

  document.getElementById("deptDetailBox").classList.remove("hidden");
  document.getElementById("selectedDeptName").textContent = dept.name;
  document.getElementById("selectedDeptPublicMsg").textContent = dept.publicMessage || "";
  document.getElementById("editDeptPublicBtn").classList.toggle("hidden", !(canPostGeneral || isMyDeptManager));
  document.getElementById("addDeptAnnBtn").classList.toggle("hidden", !(canPostGeneral || isMyDeptManager));

  if (deptAnnUnsub) { deptAnnUnsub(); deptAnnUnsub = null; }
  const container = document.getElementById("deptPrivateContainer");

  if (!isMyDept && !canPostGeneral) {
    container.innerHTML = `<div class="p-6 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-semibold text-center">🔒 التعليمات الداخلية الخاصة بـ (${escapeHtml(dept.name)}) متاحة لموظفي الإدارة فقط.</div>`;
    return;
  }

  container.innerHTML = `<div id="deptAnnouncementsList" class="space-y-4"></div>`;
  deptAnnUnsub = api.listenDeptAnnouncements(deptId, (items) => {
    deptAnns = sortAnns(items);
    renderAnnsList("deptAnnouncementsList", deptAnns, canPostGeneral || isMyDeptManager);
  });
}

document.getElementById("editDeptPublicBtn").onclick = async () => {
  const dept = departments.find(d => d.id === selectedDeptId);
  const msg = prompt("الرسالة العامة للقسم (يشوفها جميع الموظفين):", dept?.publicMessage || "");
  if (msg !== null) await api.saveDepartmentPublicMsg(selectedDeptId, dept.name, msg.trim());
};

window.showReaders = (id, scope) => {
  const item = (scope === "general" ? generalAnns : deptAnns).find(a => a.id === id);
  const details = Object.values(item?.readDetails || {});
  const list = document.getElementById("readersList");
  list.innerHTML = details.length
    ? details.map(r => `<div class="p-2.5 rounded-xl bg-brand-light flex justify-between items-center"><strong>${escapeHtml(r.name)}</strong><span class="text-xs text-gray-500">${escapeHtml(deptNameOf(r.departmentId))} • ${escapeHtml(r.at || '')}</span></div>`).join("")
    : `<p class="text-center text-gray-400 py-4">لم يؤكد أي موظف الاطلاع بعد.</p>`;
  document.getElementById("readersModal").classList.remove("hidden");
};

window.ackAnn = (id) => api.acknowledgeAnnouncement(id, currentUser);
window.delAnn = (id) => confirm("حذف هذه التعليمات؟") && api.deleteAnnouncement(id);

document.getElementById("annImage").onchange = (e) => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      const s = img.width > 900 ? 900 / img.width : 1;
      c.width = img.width * s; c.height = img.height * s;
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      currentImageData = c.toDataURL("image/jpeg", 0.72);
      document.getElementById("annImgPreview").src = currentImageData;
      document.getElementById("annImgPreviewBox").classList.remove("hidden");
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
};
document.getElementById("annRemoveImgBtn").onclick = () => { currentImageData = ""; document.getElementById("annImage").value = ""; document.getElementById("annImgPreviewBox").classList.add("hidden"); };

function openAnnModal(scope, deptId = "") {
  document.getElementById("annForm").reset();
  document.getElementById("annEditId").value = "";
  document.getElementById("annScope").value = scope;
  document.getElementById("annDeptId").value = deptId;
  currentImageData = "";
  document.getElementById("annImgPreviewBox").classList.add("hidden");
  document.getElementById("annModalTitle").textContent = scope === "general" ? "نشر تعميم عام" : `نشر تعليمات (${deptNameOf(deptId)})`;
  document.getElementById("annModal").classList.remove("hidden");
}
document.getElementById("addGeneralAnnBtn").onclick = () => openAnnModal("general");
document.getElementById("addDeptAnnBtn").onclick = () => openAnnModal("department", selectedDeptId);

window.editAnn = (id, scope) => {
  const item = (scope === "general" ? generalAnns : deptAnns).find(a => a.id === id);
  if (!item) return;
  document.getElementById("annEditId").value = item.id;
  document.getElementById("annScope").value = item.scope;
  document.getElementById("annDeptId").value = item.departmentId || "";
  document.getElementById("annTitle").value = item.title;
  document.getElementById("annCategory").value = item.category;
  document.getElementById("annPinned").checked = !!item.pinned;
  document.getElementById("annContent").value = item.content;
  currentImageData = item.imageUrl || "";
  document.getElementById("annImgPreviewBox").classList.toggle("hidden", !currentImageData);
  if (currentImageData) document.getElementById("annImgPreview").src = currentImageData;
  document.getElementById("annModalTitle").textContent = "تعديل التعليمات";
  document.getElementById("annModal").classList.remove("hidden");
};

document.getElementById("annForm").onsubmit = async (e) => {
  e.preventDefault();
  const editId = document.getElementById("annEditId").value;
  const payload = {
    title: document.getElementById("annTitle").value.trim(),
    category: document.getElementById("annCategory").value,
    pinned: document.getElementById("annPinned").checked,
    content: document.getElementById("annContent").value.trim(),
    scope: document.getElementById("annScope").value,
    departmentId: document.getElementById("annDeptId").value,
    imageUrl: currentImageData
  };
  if (editId) await api.updateAnnouncement(editId, payload);
  else await api.addAnnouncement({ ...payload, authorName: currentUser.name, authorId: currentUser.uid });
  window.closeModal("annModal");
};

// ==================== رسالة رئيس مجلس الأمناء والروابط والفعاليات ====================
document.getElementById("readChairmanFullBtn").onclick = () => {
  document.getElementById("chairmanModalHeading").textContent = chairmanData.title;
  document.getElementById("chairmanReadView").textContent = chairmanData.body;
  document.getElementById("chairmanReadView").classList.remove("hidden");
  document.getElementById("chairmanEditForm").classList.add("hidden");
  document.getElementById("chairmanModal").classList.remove("hidden");
};
document.getElementById("editChairmanBtn").onclick = () => {
  document.getElementById("chairmanModalHeading").textContent = "تعديل رسالة الإدارة العليا";
  document.getElementById("chairmanTitleInput").value = chairmanData.title;
  document.getElementById("chairmanBodyInput").value = chairmanData.body;
  document.getElementById("chairmanReadView").classList.add("hidden");
  document.getElementById("chairmanEditForm").classList.remove("hidden");
  document.getElementById("chairmanModal").classList.remove("hidden");
};
document.getElementById("chairmanEditForm").onsubmit = async (e) => {
  e.preventDefault();
  await api.saveChairmanMessage({ title: document.getElementById("chairmanTitleInput").value.trim(), body: document.getElementById("chairmanBodyInput").value.trim() });
  window.closeModal("chairmanModal");
};

document.getElementById("addLinkBtn").onclick = () => { document.getElementById("linkForm").reset(); document.getElementById("linkModal").classList.remove("hidden"); };
document.getElementById("linkForm").onsubmit = async (e) => {
  e.preventDefault();
  await api.addQuickLink({ title: document.getElementById("linkTitle").value.trim(), url: document.getElementById("linkUrl").value.trim() });
  window.closeModal("linkModal");
};
window.delLink = (id) => api.deleteQuickLink(id);

document.getElementById("addEventBtn").onclick = () => { document.getElementById("eventForm").reset(); document.getElementById("eventModal").classList.remove("hidden"); };
document.getElementById("eventForm").onsubmit = async (e) => {
  e.preventDefault();
  await api.addEvent({ title: document.getElementById("eventTitle").value.trim(), date: document.getElementById("eventDate").value, time: document.getElementById("eventTime").value.trim() });
  window.closeModal("eventModal");
};
window.delEvent = (id) => api.deleteEvent(id);

// ==================== الشكاوى والرسائل ====================
document.getElementById("complaintForm").onsubmit = async (e) => {
  e.preventDefault();
  await api.sendComplaint({
    senderId: currentUser.uid,
    senderName: currentUser.name,
    departmentId: currentUser.departmentId,
    targetType: document.getElementById("compTarget").value,
    subject: document.getElementById("compSubject").value.trim(),
    message: document.getElementById("compMessage").value.trim()
  });
  e.target.reset();
  alert("تم إرسال رسالتك بنجاح.");
};

function renderComplaints(items) {
  const box = document.getElementById("complaintsList");
  if (!items.length) { box.innerHTML = `<div class="bg-white p-6 rounded-2xl border text-center text-sm text-gray-400">لا توجد رسائل أو شكاوى.</div>`; return; }
  const canReply = currentUser.role === "super_admin" || currentUser.role === "dept_manager";

  box.innerHTML = items.map(c => `
    <div class="bg-white p-5 rounded-2xl border border-brand-border shadow-sm space-y-2">
      <div class="flex justify-between items-center text-xs">
        <span class="font-bold text-brand-navy">${escapeHtml(c.senderName)} (${escapeHtml(deptNameOf(c.departmentId))}) ← ${c.targetType === 'super_admin' ? 'الإدارة العليا' : 'مدير الإدارة'}</span>
        <span class="px-2.5 py-0.5 rounded-full font-bold ${c.status === 'تم الرد' ? 'bg-brand-mint/20 text-brand-dark' : 'bg-amber-100 text-amber-800'}">${escapeHtml(c.status)}</span>
      </div>
      <h4 class="font-extrabold text-sm text-brand-dark">${escapeHtml(c.subject)}</h4>
      <p class="text-sm text-gray-700 whitespace-pre-line">${escapeHtml(c.message)}</p>
      ${c.reply ? `<div class="p-3 rounded-xl bg-brand-light border-r-4 border-brand-navy text-xs"><strong>الرد (${escapeHtml(c.repliedBy || 'الإدارة')}):</strong> ${escapeHtml(c.reply)}</div>` : ''}
      ${canReply && c.senderId !== currentUser.uid ? `<button onclick="window.replyComp('${c.id}')" class="text-xs font-bold text-brand-steel hover:underline">كتابة / تعديل الرد</button>` : ''}
    </div>
  `).join("");
}

window.replyComp = async (id) => {
  const reply = prompt("اكتب الرد على الرسالة:");
  if (reply && reply.trim()) await api.replyComplaint(id, reply.trim(), currentUser.name);
};

// ==================== إدارة المستخدمين وآخر ظهور ====================
function renderUsersTable() {
  document.getElementById("usersTable").innerHTML = allUsers.map(u => `
    <div class="p-3 rounded-xl border border-brand-border flex flex-wrap items-center justify-between gap-3 text-sm">
      <div>
        <p class="font-bold text-brand-navy">${escapeHtml(u.name)} <span class="text-xs text-gray-400">(${escapeHtml(u.grade || '-')})</span></p>
        <p class="text-xs text-gray-500">${escapeHtml(u.email)} • <span class="text-brand-teal font-semibold">آخر دخول: ${formatTs(u.lastSeen)}</span></p>
      </div>
      <div class="flex items-center gap-2">
        <select onchange="window.changeUserDept('${u.uid}', this.value)" class="px-2 py-1 rounded-lg border text-xs">
          ${departments.map(d => `<option value="${d.id}" ${u.departmentId === d.id ? 'selected' : ''}>${escapeHtml(d.name)}</option>`).join("")}
        </select>
        <select onchange="window.changeUserRole('${u.uid}', this.value)" class="px-2 py-1 rounded-lg border text-xs font-bold">
          <option value="employee" ${u.role === 'employee' ? 'selected' : ''}>موظف</option>
          <option value="dept_manager" ${u.role === 'dept_manager' ? 'selected' : ''}>مدير إدارة</option>
          <option value="hr" ${u.role === 'hr' ? 'selected' : ''}>HR</option>
          <option value="super_admin" ${u.role === 'super_admin' ? 'selected' : ''}>الإدارة العليا</option>
        </select>
      </div>
    </div>
  `).join("");
}
window.changeUserRole = (uid, role) => api.updateUser(uid, { role });
window.changeUserDept = (uid, departmentId) => api.updateUser(uid, { departmentId });
