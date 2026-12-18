// 함께 읽어요 — Firebase(Firestore + 익명 로그인)로 기록 보내기
// 앱 화면이 먼저 뜬 다음에 이 파일을 불러옵니다. 실패해도 앱은 계속 돌아갑니다.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, doc, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

export async function create(config) {
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);

  // 이 휴대폰의 이용자 번호(익명 로그인). 한 번 받으면 같은 휴대폰에서는 계속 같은 번호.
  await new Promise((res) => { const un = onAuthStateChanged(auth, (u) => { un(); res(u); }); });
  if (!auth.currentUser) await signInAnonymously(auth);
  const uid = auth.currentUser.uid;

  return {
    uid,
    // recs: 기록 여러 건, summary: 이용자 요약(별명·씨앗·시간 합계)
    async push(recs, summary) {
      const b = writeBatch(db);
      recs.slice(0, 200).forEach((r) => {
        b.set(doc(db, 'users', uid, 'sessions', String(r.id)), { ...r, uid, savedAt: serverTimestamp() });
      });
      b.set(doc(db, 'users', uid), { ...summary, updatedAt: serverTimestamp() }, { merge: true });
      await b.commit();
    },
  };
}
