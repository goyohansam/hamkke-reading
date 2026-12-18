/* 함께 읽어요 — 한 그루로 자라는 나무 그림
   treeSVG(단계 번호 0~18, {happy:true/false}) → SVG 글자를 돌려줍니다. */
(function () {
  const f = (n) => (Math.round(n * 10) / 10);

  // 꽃·열매가 달리는 자리 (잎 뭉치 크기에 대한 비율, 얼굴 자리는 피함)
  const PTS = [[-0.62, -0.2], [0.6, -0.3], [0.02, -0.85], [-0.95, 0.35], [0.95, 0.3], [-0.35, -0.6], [0.38, -0.68],
    [-0.6, 0.6], [0.62, 0.62], [-1.05, -0.02], [1.05, -0.05], [0, 0.72], [-0.2, -1.0], [0.7, -0.5]];
  // 단계별 [꽃봉오리, 꽃, 열매] 개수
  const DECO = { 9: [5, 0, 0], 10: [4, 3, 0], 11: [0, 7, 0], 12: [0, 11, 0], 13: [0, 14, 0],
    14: [0, 6, 1], 15: [0, 4, 3], 16: [0, 0, 6], 17: [0, 0, 10], 18: [0, 0, 14] };

  const INK = '#4a3b2a';

  function face(cx, cy, k, happy) {
    let s = '';
    s += `<circle cx="${f(cx - 9.5 * k)}" cy="${f(cy + 3.5 * k)}" r="${f(3.4 * k)}" fill="#FF9E7A" opacity=".55"/>`;
    s += `<circle cx="${f(cx + 9.5 * k)}" cy="${f(cy + 3.5 * k)}" r="${f(3.4 * k)}" fill="#FF9E7A" opacity=".55"/>`;
    const sw = f(1.7 * k);
    if (happy) {
      // 웃는 눈 ^ ^ 과 활짝 웃는 입
      [-1, 1].forEach((d) => {
        const x = cx + d * 5.5 * k;
        s += `<path d="M${f(x - 2.6 * k)} ${f(cy)} q${f(2.6 * k)} ${f(-3.6 * k)} ${f(5.2 * k)} 0" fill="none" stroke="${INK}" stroke-width="${sw}" stroke-linecap="round"/>`;
      });
      s += `<path d="M${f(cx - 4 * k)} ${f(cy + 4 * k)} q${f(4 * k)} ${f(5.5 * k)} ${f(8 * k)} 0 z" fill="#E86A5C" stroke="${INK}" stroke-width="${f(1.2 * k)}" stroke-linejoin="round"/>`;
    } else {
      s += `<circle cx="${f(cx - 5.5 * k)}" cy="${f(cy)}" r="${f(2.1 * k)}" fill="${INK}"/>`;
      s += `<circle cx="${f(cx + 5.5 * k)}" cy="${f(cy)}" r="${f(2.1 * k)}" fill="${INK}"/>`;
      s += `<path d="M${f(cx - 3 * k)} ${f(cy + 4.5 * k)} q${f(3 * k)} ${f(3 * k)} ${f(6 * k)} 0" fill="none" stroke="${INK}" stroke-width="${sw}" stroke-linecap="round"/>`;
    }
    return s;
  }

  function leaf(x, y, deg, len, color) {
    const a = deg * Math.PI / 180;
    const cx = x + Math.cos(a) * len / 2, cy = y + Math.sin(a) * len / 2;
    return `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(len / 2)}" ry="${f(len / 3.6)}" fill="${color}" transform="rotate(${deg} ${f(cx)} ${f(cy)})"/>`;
  }

  function flower(x, y, s) {
    let o = '';
    for (let i = 0; i < 5; i++) {
      const a = (i * 72 - 90) * Math.PI / 180;
      o += `<circle cx="${f(x + Math.cos(a) * s * 0.62)}" cy="${f(y + Math.sin(a) * s * 0.62)}" r="${f(s * 0.56)}" fill="#FFC4D9"/>`;
    }
    return o + `<circle cx="${f(x)}" cy="${f(y)}" r="${f(s * 0.42)}" fill="#FFD76A"/>`;
  }
  function bud(x, y, s) {
    return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(s * 0.62)}" fill="#FF9DBB"/><circle cx="${f(x - s * 0.15)}" cy="${f(y - s * 0.18)}" r="${f(s * 0.22)}" fill="#fff" opacity=".6"/>`;
  }
  function fruit(x, y, s) {
    return `<path d="M${f(x)} ${f(y - s * 0.8)} q${f(s * 0.2)} ${f(-s * 0.7)} ${f(s * 0.7)} ${f(-s * 0.7)}" fill="none" stroke="#7A5A3A" stroke-width="${f(Math.max(1, s * 0.22))}" stroke-linecap="round"/>` +
      `<circle cx="${f(x)}" cy="${f(y)}" r="${f(s)}" fill="#EF5B4C"/>` +
      `<circle cx="${f(x - s * 0.32)}" cy="${f(y - s * 0.36)}" r="${f(s * 0.28)}" fill="#fff" opacity=".6"/>`;
  }
  function sparkle(x, y, s, color) {
    return `<path d="M${f(x)} ${f(y - s)} Q${f(x)} ${f(y)} ${f(x + s)} ${f(y)} Q${f(x)} ${f(y)} ${f(x)} ${f(y + s)} Q${f(x)} ${f(y)} ${f(x - s)} ${f(y)} Q${f(x)} ${f(y)} ${f(x)} ${f(y - s)}z" fill="${color || '#F4C64D'}"/>`;
  }

  function sprout(idx, happy) {
    let s = '';
    if (idx === 0) {
      s += `<ellipse cx="100" cy="180" rx="46" ry="11" fill="#C9A27A"/>`;
      s += `<ellipse cx="100" cy="156" rx="19" ry="23" fill="#B98A5E"/>`;
      s += `<ellipse cx="93" cy="145" rx="5" ry="7" fill="#fff" opacity=".25"/>`;
      s += face(100, 158, 1.0, happy);
      return s;
    }
    const h = [0, 30, 50, 70][idx];
    const top = 152 - h;
    // 줄기
    s += `<path d="M100 154 Q${f(96 - idx)} ${f(152 - h / 2)} 100 ${f(top)}" fill="none" stroke="#4FB477" stroke-width="6" stroke-linecap="round"/>`;
    // 잎
    const L = [0, 20, 28, 30][idx];
    s += leaf(100, top + 2, -150, L, '#5CBC7B') + leaf(100, top + 2, -30, L, '#6AC98A');
    if (idx === 3) s += leaf(99, top + 34, -168, 24, '#54B373') + leaf(100, top + 34, -12, 24, '#63C383');
    // 씨앗 몸통(얼굴) + 앞쪽 흙
    s += `<ellipse cx="100" cy="166" rx="17" ry="18" fill="#B98A5E"/>`;
    s += face(100, 165, 0.9, happy);
    s += `<path d="M52 184 Q100 168 148 184 Q100 196 52 184z" fill="#C9A27A"/>`;
    return s;
  }

  function tree(idx, happy) {
    let s = '';
    const g = Math.min(1, (idx - 4) / 4);
    const H = 34 + 36 * g, w = 10 + 10 * g, R = 26 + 30 * g;
    const cx = 100, cy = 182 - H - R * 0.55;
    const X = (dx) => cx + dx * R, Y = (dy) => cy + dy * R;

    if (idx === 18) s += `<circle cx="${cx}" cy="${f(cy)}" r="${f(R * 1.55)}" fill="#F4C64D" opacity=".2"/>`;
    // 줄기
    s += `<path d="M${f(100 - w * 0.8)} 183 Q${f(100 - w * 0.5)} ${f(183 - H * 0.5)} ${f(100 - w / 2)} ${f(183 - H)} L${f(100 + w / 2)} ${f(183 - H)} Q${f(100 + w * 0.5)} ${f(183 - H * 0.5)} ${f(100 + w * 0.8)} 183z" fill="#A9774B"/>`;
    // 잎 뭉치
    if (idx >= 8) {
      s += `<circle cx="${f(X(-0.92))}" cy="${f(Y(-0.38))}" r="${f(R * 0.46)}" fill="#54B373"/>`;
      s += `<circle cx="${f(X(0.92))}" cy="${f(Y(-0.42))}" r="${f(R * 0.46)}" fill="#63C383"/>`;
    }
    s += `<circle cx="${f(X(0))}" cy="${f(Y(-0.45))}" r="${f(R * 0.72)}" fill="#6AC98A"/>`;
    s += `<circle cx="${f(X(-0.62))}" cy="${f(Y(0.25))}" r="${f(R * 0.68)}" fill="#54B373"/>`;
    s += `<circle cx="${f(X(0.62))}" cy="${f(Y(0.25))}" r="${f(R * 0.68)}" fill="#63C383"/>`;
    s += `<circle cx="${cx}" cy="${f(cy)}" r="${f(R)}" fill="#5CBC7B"/>`;
    // 얼굴
    s += face(cx, cy + R * 0.08, R / 34, happy);
    // 꽃봉오리·꽃·열매
    const d = DECO[idx];
    if (d) {
      const size = Math.max(4, R * 0.115);
      let i = 0;
      for (let n = 0; n < d[2]; n++, i++) s += fruit(X(PTS[i][0]), Y(PTS[i][1]), size * 1.05);
      for (let n = 0; n < d[1]; n++, i++) s += flower(X(PTS[i][0]), Y(PTS[i][1]), size);
      for (let n = 0; n < d[0]; n++, i++) s += bud(X(PTS[i][0]), Y(PTS[i][1]), size);
    }
    if (idx === 13) s += `<ellipse cx="30" cy="150" rx="4" ry="2.6" fill="#FFC4D9" transform="rotate(-30 30 150)"/><ellipse cx="172" cy="138" rx="4" ry="2.6" fill="#FFC4D9" transform="rotate(25 172 138)"/><ellipse cx="160" cy="170" rx="4" ry="2.6" fill="#FFC4D9" transform="rotate(-15 160 170)"/>`;
    if (idx === 18) s += sparkle(22, 60, 7) + sparkle(180, 44, 8) + sparkle(172, 150, 5) + sparkle(28, 140, 5);
    return s;
  }

  window.treeSVG = function (idx, opts) {
    idx = Math.max(0, Math.min(18, idx | 0));
    const happy = !!(opts && opts.happy);
    const small = idx <= 3;   // 씨앗·새싹은 가까이서 크게 보여 줌
    let s = `<ellipse cx="100" cy="186" rx="${small ? 64 : 80}" ry="11" fill="#E9DAB9"/>`;
    s += small ? sprout(idx, happy) : tree(idx, happy);
    if (happy && idx !== 18) s += small ? sparkle(150, 96, 5) + sparkle(52, 112, 4, '#FFD76A') : sparkle(170, 70, 6) + sparkle(34, 96, 4.5, '#FFD76A');
    return `<svg viewBox="${small ? '25 50 150 150' : '0 0 200 200'}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${s}</svg>`;
  };
})();
