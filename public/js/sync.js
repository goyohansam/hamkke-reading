// 함께 읽어요 — Firebase(Firestore + 익명 로그인)로 기록 보내기
// 앱 화면이 먼저 뜬 다음에 이 파일을 불러옵니다. 실패해도 앱은 계속 돌아갑니다.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, doc, collection, writeBatch, serverTimestamp,
  getDoc, getDocs, setDoc, updateDoc, deleteDoc,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const KEY_LIMIT = 30;   // 열쇠를 내세울 수 있는 횟수(보안 규칙과 같은 숫자)

export async function create(config) {
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);

  // 이 휴대폰의 이용자 번호(익명 로그인). 한 번 받으면 같은 휴대폰에서는 계속 같은 번호.
  await new Promise((res) => { const un = onAuthStateChanged(auth, (u) => { un(); res(u); }); });
  if (!auth.currentUser) await signInAnonymously(auth);
  const uid = auth.currentUser.uid;

  // "이 열쇠를 알고 있어요" 하고 내세우기. 같은 열쇠면 다시 쓰지 않습니다(횟수를 아끼려고).
  // 돌려주는 값: true = 됨, false = 횟수를 다 씀
  async function assertKey(key) {
    const ref = doc(db, 'keys', uid);
    const snap = await getDoc(ref);
    const cur = snap.exists() ? snap.data() : null;
    if (cur && cur.key === key) return true;
    const n = cur ? (cur.n || 0) + 1 : 1;
    if (n > KEY_LIMIT) return false;
    await setDoc(ref, { key: key, n: n, at: serverTimestamp() });
    return true;
  }

  return {
    uid,

    // recs: 기록 여러 건(한 번에 200건까지), summary: 이용자 요약(별명·씨앗·시간 합계)
    async push(recs, summary) {
      const b = writeBatch(db);
      recs.slice(0, 200).forEach((r) => {
        b.set(doc(db, 'users', uid, 'sessions', String(r.id)), { ...r, uid, savedAt: serverTimestamp() });
      });
      b.set(doc(db, 'users', uid), { ...summary, updatedAt: serverTimestamp() }, { merge: true });
      await b.commit();
    },

    // 되찾기 열쇠 등록. 'ok' = 등록됨, 'taken' = 다른 사람이 같은 별명+숫자를 씀, 'limit' = 횟수를 다 씀
    async setKey(key, oldKey) {
      if (!(await assertKey(key))) return 'limit';
      const ref = doc(db, 'recover', key);
      const snap = await getDoc(ref);
      if (snap.exists() && snap.data().uid !== uid) return 'taken';
      if (!snap.exists()) await setDoc(ref, { uid: uid, at: serverTimestamp() });
      if (oldKey && oldKey !== key) await deleteDoc(doc(db, 'recover', oldKey)).catch(() => {});
      return 'ok';
    },

    // 열쇠로 예전 기록 찾아 오기. { state: 'limit' | 'none' | 'ok', from, user, sessions }
    async restore(key) {
      if (!(await assertKey(key))) return { state: 'limit' };
      const snap = await getDoc(doc(db, 'recover', key));
      if (!snap.exists()) return { state: 'none' };
      const from = snap.data().uid;
      const u = await getDoc(doc(db, 'users', from));
      const ss = await getDocs(collection(db, 'users', from, 'sessions'));
      return { state: 'ok', from: from, self: from === uid, user: u.exists() ? u.data() : {}, sessions: ss.docs.map((d) => d.data()) };
    },

    // 되찾은 기록을 이 휴대폰 것으로 돌려놓기(열쇠가 이제 이 휴대폰을 가리킴)
    async takeover(key, from) {
      // 순서 주의: 열쇠가 아직 예전 기록을 가리킬 때만 "옮겨 갔어요" 표시를 남길 수 있습니다.
      if (from && from !== uid) await updateDoc(doc(db, 'users', from), { movedTo: uid }).catch(() => {});
      await setDoc(doc(db, 'recover', key), { uid: uid, at: serverTimestamp() });
    },
  };
}
