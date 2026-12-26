/* ============================================================================
 * OB-SIM PPH — Bedside POCUS / Ultrasound View
 * ============================================================================ */
(function (global) {
  'use strict';
  const OBSIM = (global.OBSIM = global.OBSIM || {});

  function drawUsg() {
    const S = OBSIM.S;
    const cv = document.getElementById('usg');
    if (!cv || !S) return;
    const g = cv.getContext('2d'), W = 800, H = 640;
    g.fillStyle = '#02060a'; g.fillRect(0, 0, W, H);
    const ax = 400, ay = 30, R = 520;
    g.save();
    g.beginPath(); g.moveTo(ax, ay); g.arc(ax, ay, R, Math.PI * 0.22, Math.PI * 0.78); g.closePath(); g.clip();
    const bg = g.createLinearGradient(0, 0, 0, 560);
    bg.addColorStop(0, '#5d5d5d'); bg.addColorStop(0.15, '#3a3a3a'); bg.addColorStop(1, '#1d1d1d');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const blob = (x, y, rx, ry, rot, fill, blur = 8) => {
      g.save(); g.filter = `blur(${blur}px)`; g.fillStyle = fill;
      g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fill(); g.restore();
    };
    for (let i = 0; i < 5; i++) blob(400, 70 + i * 14, 330, 3, 0, i % 2 ? '#8a8a8a' : '#2a2a2a', 3);

    if (S.probe === 'uterus') {
      if (S.did.foley === undefined) {
        blob(555, 225, 105, 72, 0.25, '#a0a0a0', 3);
        blob(555, 225, 97, 64, 0.25, '#050505', 4);
      }
      blob(385, 330, 215, 112, -0.2, '#8f8f8f', 12);
      blob(385, 330, 190, 92, -0.2, '#6b6b6b', 14);
      const state = (S.c.usg === 'mass' && S.evac) ? 'empty' : S.c.usg;
      if (state === 'empty') {
        blob(388, 330, 135, 6, -0.2, '#e4e4e4', 2);
      } else if (state === 'mass') {
        blob(370, 332, 120, 40, -0.2, '#222', 8);
        blob(362, 333, 74, 34, -0.1, '#d6d6d6', 5);
        blob(345, 326, 24, 16, 0.4, '#f2f2f2', 3);
        blob(392, 343, 20, 12, 0, '#666', 3);
        blob(470, 312, 55, 5, -0.2, '#cfcfcf', 2);
      } else {
        blob(380, 332, 150, 42, -0.2, '#2c2c2c', 7);
        blob(345, 345, 55, 22, 0, '#555', 6);
        blob(420, 318, 40, 16, -0.3, '#474747', 6);
        blob(372, 322, 25, 10, 0, '#141414', 5);
      }
    } else {
      blob(300, 250, 250, 150, 0.25, '#787878', 16);
      blob(505, 380, 120, 72, 0.5, '#3c3c3c', 7);
      blob(505, 380, 55, 30, 0.5, '#b9b9b9', 8);
      g.save(); g.filter = 'blur(3px)'; g.strokeStyle = '#e8e8e8'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(330, 430); g.quadraticCurveTo(440, 300, 610, 315); g.stroke(); g.restore();
    }

    const img = g.getImageData(0, 0, W, H), d = img.data;
    let seed = 7;
    for (let y = 0; y < H; y += 2) {
      for (let x = 0; x < W; x += 3) {
        seed = (seed * 16807) % 2147483647;
        const n = 0.55 + (seed % 1000) / 1000 * 0.95;
        for (let yy = 0; yy < 2; yy++) {
          for (let xx = 0; xx < 3; xx++) {
            const i = ((y + yy) * W + x + xx) * 4;
            if (i < d.length) { d[i] *= n; d[i + 1] *= n; d[i + 2] *= n; }
          }
        }
      }
    }
    g.putImageData(img, 0, 0);
    g.restore();

    g.fillStyle = '#cfe0f2'; g.font = '600 17px system-ui';
    g.fillText(S.probe === 'uterus' ? 'POCUS · UTERUS SAGITAL (TRANSABDOMINAL)' : 'POCUS · MORISON POUCH (RUQ)', 18, 30);
    g.font = '13.5px system-ui'; g.fillStyle = '#8da2bb';
    g.fillText('Curvilinear C5-1 MHz · depth 15 cm', 18, 52);
    for (let i = 1; i <= 7; i++) g.fillRect(770, 60 + i * 68, 14, 2);
  }

  OBSIM.VIEWS.usg = {
    render(el) {
      const S = OBSIM.S, api = OBSIM.api;
      el.innerHTML = `<canvas class="usg" id="usg" width="800" height="640" aria-label="Citra USG bedside"></canvas>
        <div class="pactions" style="max-width:96%">
          <button class="sbtn" id="pbU">Probe: Uterus sagital</button>
          <button class="sbtn" id="pbR">Probe: RUQ (cairan bebas)</button>
          <button class="sbtn primary" id="usgRead">Catat Interpretasi</button>
          <button class="sbtn" id="usgBack">Kembali</button>
        </div>`;
      el.querySelector('#pbU').onclick = () => { S.probe = 'uterus'; drawUsg(); };
      el.querySelector('#pbR').onclick = () => { S.probe = 'ruq'; drawUsg(); api.mark('ruq'); };
      el.querySelector('#usgBack').onclick = () => api.setView('bay');
      el.querySelector('#usgRead').onclick = () => {
        const truth = (S.c.usg === 'mass' && S.evac) ? 'empty' : S.c.usg;
        const opt = (k, t) => [t, () => {
          if (k === truth) {
            api.mark('usg');
            api.spendActionTime('usg_read');
            api.log('POCUS: interpretasi dicatat.', 'good');
            api.finding('Interpretasi POCUS Tepat', `<p>${t}. Tidak tampak cairan bebas di ruang Morison (RUQ).</p>`);
            api.renderAll();
          } else {
            api.toast('Evaluasi Ulang Citra', 'Perhatikan isi kavum uteri: ketebalan stripe endometrium, batas massa ekogenik, vs bekuan darah.', 'bad');
          }
        }];
        api.choose('Interpretasi POCUS Transabdominal', 'Temuan apa yang terlihat di kavum uteri?', [
          opt('empty', 'Stripe endometrium tipis; kavum uteri bersih tanpa sisa jaringan'),
          opt('mass', 'Massa ekogenik heterogen berbatas di kavum — curiga retensi sisa plasenta'),
          opt('clot', 'Koleksi campuran hipo–isoekoik tanpa massa solid — sesuai bekuan darah')
        ]);
      };
      drawUsg();
    },
    update() {}
  };
})(window);
