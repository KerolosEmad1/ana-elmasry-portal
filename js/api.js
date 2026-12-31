import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, addDoc, onSnapshot, query, where, orderBy, serverTimestamp, arrayUnion, getDocs } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDyxC0wsyt8cfHVEjGJ9x4A8SPegPg6yZ4",
  authDomain: "ana-elmasry-portal.firebaseapp.com",
  projectId: "ana-elmasry-portal",
  storageBucket: "ana-elmasry-portal.firebasestorage.app",
  messagingSenderId: "807105779662",
  appId: "1:807105779662:web:594834fc0ef50cff497d9f",
  measurementId: "G-KCJPL7HN2R"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

export const DEFAULT_DEPARTMENTS = [
  { id: "it", name: "تكنولوجيا المعلومات IT", publicMessage: "دعم الأنظمة والشبكات وتطوير البرامج لجميع الفروع." },
  { id: "finance", name: "الإدارة المالية", publicMessage: "متابعة الحسابات، الموازنات، والمستحقات المالية." },
  { id: "hr", name: "الموارد البشرية HR", publicMessage: "شؤون العاملين، الإجازات، والتدريب والتطوير." },
  { id: "operations", name: "العمليات والفروع", publicMessage: "متابعة سير العمل اليومي وتنسيق العمليات بالفروع." },
  { id: "marketing", name: "التسويق والاتصال", publicMessage: "الهوية البصرية والتواصل الداخلي والخارجي." }
];

export const api = {
  onAuthChange: (cb) => onAuthStateChanged(auth, cb),
  login: (email, pass) => signInWithEmailAndPassword(auth, email, pass),
  logout: () => signOut(auth),

  async register({ name, departmentId, grade, email, password }) {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await setDoc(doc(db, "users", cred.user.uid), {
      name, departmentId, grade, email, role: "employee",
      lastSeen: serverTimestamp(),
      createdAt: serverTimestamp()
    });
    return cred.user;
  },

  async getUserProfile(uid) {
    const snap = await getDoc(doc(db, "users", uid));
    return snap.exists() ? { uid, ...snap.data() } : null;
  },

  async getAllUsers() {
    const snap = await getDocs(collection(db, "users"));
    return snap.docs.map(d => ({ uid: d.id, ...d.data() }));
  },

  listenAllUsers: (cb) => onSnapshot(collection(db, "users"), (s) => {
    cb(s.docs.map(d => ({ uid: d.id, ...d.data() })));
  }),

  updateUser: (uid, data) => updateDoc(doc(db, "users", uid), data),

  // تحديث وقت آخر دخول للموظف
  updateLastSeen: (uid) => updateDoc(doc(db, "users", uid), { lastSeen: serverTimestamp() }).catch(() => {}),

  // رسالة رئيس مجلس الأمناء
  listenChairmanMessage: (cb) => onSnapshot(doc(db, "settings", "chairman"), (snap) => {
    cb(snap.exists() ? snap.data() : {
      title: "رسالة رئيس مجلس الأمناء",
      body: "أهلاً بكم في بوابة أنا المصري الداخلية. تهدف هذه البوابة إلى تسهيل التواصل المباشر ونقل التعليمات والتحديثات بدقة ووضوح لجميع الزملاء في كافة الإدارات والفروع."
    });
  }),
  saveChairmanMessage: (data) => setDoc(doc(db, "settings", "chairman"), { ...data, updatedAt: serverTimestamp() }, { merge: true }),

  // الروابط السريعة
  listenQuickLinks: (cb) => onSnapshot(collection(db, "quick_links"), (s) => cb(s.docs.map(d => ({ id: d.id, ...d.data() })))),
  addQuickLink: (data) => addDoc(collection(db, "quick_links"), { ...data, createdAt: serverTimestamp() }),
  deleteQuickLink: (id) => deleteDoc(doc(db, "quick_links", id)),

  // الفعاليات
  listenEvents: (cb) => onSnapshot(query(collection(db, "events"), orderBy("date", "asc")), (s) => cb(s.docs.map(d => ({ id: d.id, ...d.data() })))),
  addEvent: (data) => addDoc(collection(db, "events"), { ...data, createdAt: serverTimestamp() }),
  deleteEvent: (id) => deleteDoc(doc(db, "events", id)),

  // الإدارات
  listenDepartments: (cb) => onSnapshot(collection(db, "departments"), (snap) => {
    const map = {};
    DEFAULT_DEPARTMENTS.forEach(d => map[d.id] = { ...d });
    snap.docs.forEach(d => map[d.id] = { id: d.id, ...map[d.id], ...d.data() });
    cb(Object.values(map));
  }),
  saveDepartmentPublicMsg: (deptId, name, publicMessage) => setDoc(doc(db, "departments", deptId), { name, publicMessage, updatedAt: serverTimestamp() }, { merge: true }),

  // التعاميم العامة
  listenGeneralAnnouncements: (cb) => {
    const q = query(collection(db, "announcements"), where("scope", "==", "general"));
    return onSnapshot(q, (s) => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))));
  },

  // تعليمات إدارة محددة
  listenDeptAnnouncements: (deptId, cb) => {
    const q = query(collection(db, "announcements"), where("scope", "==", "department"), where("departmentId", "==", deptId));
    return onSnapshot(q, (s) => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))));
  },

  addAnnouncement: (data) => addDoc(collection(db, "announcements"), { ...data, readBy: [], readDetails: {}, createdAt: serverTimestamp() }),
  updateAnnouncement: (id, data) => updateDoc(doc(db, "announcements", id), { ...data, updatedAt: serverTimestamp() }),
  deleteAnnouncement: (id) => deleteDoc(doc(db, "announcements", id)),

  acknowledgeAnnouncement: (id, user) => updateDoc(doc(db, "announcements", id), {
    readBy: arrayUnion(user.uid),
    [`readDetails.${user.uid}`]: {
      name: user.name,
      departmentId: user.departmentId,
      at: new Date().toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" })
    }
  }),

  // الشكاوى والرسائل
  sendComplaint: (data) => addDoc(collection(db, "complaints"), { ...data, status: "جديدة", reply: "", createdAt: serverTimestamp() }),
  replyComplaint: (id, reply, repliedBy) => updateDoc(doc(db, "complaints", id), { reply, repliedBy, status: "تم الرد", repliedAt: serverTimestamp() }),
  listenComplaints: (user, cb) => {
    let q;
    if (user.role === "super_admin") {
      q = query(collection(db, "complaints"));
    } else if (user.role === "dept_manager") {
      q = query(
        collection(db, "complaints"),
        where("departmentId", "==", user.departmentId),
        where("targetType", "==", "dept_manager")
      );
    } else {
      q = query(collection(db, "complaints"), where("senderId", "==", user.uid));
    }
    return onSnapshot(q, (s) => {
      const items = s.docs.map(d => ({ id: d.id, ...d.data() }));
      items.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      cb(items);
    }, (err) => console.error("Complaints error:", err));
  },

  // ==================== الشات والجروبات ====================
  listenChatGroups: (user, cb) => {
    const q = user.role === "super_admin"
      ? query(collection(db, "chat_groups"))
      : query(collection(db, "chat_groups"), where("members", "array-contains", user.uid));
    return onSnapshot(q, (s) => {
      const items = s.docs.map(d => ({ id: d.id, ...d.data() }));
      items.sort((a, b) => (b.lastMessageAt?.seconds || b.createdAt?.seconds || 0) - (a.lastMessageAt?.seconds || a.createdAt?.seconds || 0));
      cb(items);
    }, (err) => console.error("Chat groups error:", err));
  },

  createChatGroup: ({ name, createdBy, createdByName, members }) => addDoc(collection(db, "chat_groups"), {
    name, createdBy, createdByName, members,
    lastMessage: "تم إنشاء الجروب",
    lastMessageAt: serverTimestamp(),
    createdAt: serverTimestamp()
  }),

  addMembersToGroup: (groupId, memberUids) => updateDoc(doc(db, "chat_groups", groupId), {
    members: arrayUnion(...memberUids)
  }),

  deleteChatGroup: (groupId) => deleteDoc(doc(db, "chat_groups", groupId)),

  listenGroupMessages: (groupId, cb) => {
    const q = query(collection(db, "chat_groups", groupId, "messages"), orderBy("createdAt", "asc"));
    return onSnapshot(q, (s) => cb(s.docs.map(d => ({ id: d.id, ...d.data() }))));
  },

  async sendChatMessage(groupId, user, text) {
    const nowStr = new Date().toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "medium" });
    await addDoc(collection(db, "chat_groups", groupId, "messages"), {
      senderId: user.uid,
      senderName: user.name,
      senderDept: user.departmentId || "",
      text,
      createdAt: serverTimestamp(),
      seenBy: {
        [user.uid]: { name: user.name, departmentId: user.departmentId || "", at: nowStr }
      }
    });
    await updateDoc(doc(db, "chat_groups", groupId), {
      lastMessage: `${user.name}: ${text.slice(0, 45)}`,
      lastMessageAt: serverTimestamp()
    });
  },

  markMessageSeen: (groupId, msgId, user) => updateDoc(doc(db, "chat_groups", groupId, "messages", msgId), {
    [`seenBy.${user.uid}`]: {
      name: user.name,
      departmentId: user.departmentId || "",
      at: new Date().toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "medium" })
    }
  }).catch(() => {})
};
