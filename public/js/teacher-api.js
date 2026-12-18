// 함께 읽어요 — 선생님용 화면이 Firebase와 주고받는 부분 (읽기 전용)
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, doc, collection, writeBatch, serverTimestamp,
  getDocFromServer, getDocsFromServer, setDoc, deleteDoc,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

export async function create(config) {
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  await new Promise((res) => { const un = onAuthStateChanged(auth, (u) => { un(); res(u); }); });
  if (!auth.currentUser) await signInAnonymously(auth);
  const uid = auth.currentUser.uid;
  const denied = (e) => e && e.code === 'permission-denied';

  return {
    // 이 기기가 선생님으로 들어와 있는가
    async isTeacher() {
      try { return (await getDocFromServer(doc(db, 'teachers', uid))).exists(); } catch (e) { if (denied(e)) return false; throw e; }
    },
    // 선생님 번호가 이미 정해져 있는가 ('yes' | 'no' | 'norules' = 새 보안 규칙을 아직 게시하지 않음)
    async ready() {
      try { return (await getDocFromServer(doc(db, 'admin', 'ready'))).exists() ? 'yes' : 'no'; }
      catch (e) { if (denied(e)) return 'norules'; throw e; }
    },
    // 맨 처음 한 번: 선생님 번호 정하기
    async setSecret(hash) {
      const b = writeBatch(db);
      b.set(doc(db, 'admin', 'secret'), { hash: hash });
      b.set(doc(db, 'admin', 'ready'), { at: serverTimestamp() });
      await b.commit();
    },
    // 선생님 번호로 들어가기 (맞으면 true)
    async enter(hash) {
      try { await setDoc(doc(db, 'teachers', uid), { codeHash: hash, at: serverTimestamp() }); return true; }
      catch (e) { if (denied(e)) return false; throw e; }
    },
    async leave() { await deleteDoc(doc(db, 'teachers', uid)); },
    // 이용자 요약 모두
    async listUsers() {
      const ss = await getDocsFromServer(collection(db, 'users'));
      return ss.docs.map((d) => Object.assign({ uid: d.id }, d.data()));
    },
    // 한 사람의 기록 모두
    async listSessions(userId) {
      const ss = await getDocsFromServer(collection(db, 'users', userId, 'sessions'));
      return ss.docs.map((d) => d.data());
    },
  };
}
