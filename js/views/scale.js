/* ============================================================================
 * OB-SIM PPH — Quantitative Blood Loss (QBL) & Visual Estimation View
 * Dry weights: maternity pad 17 g, underpad 68 g, kidney dish 141 g
 * ============================================================================ */
(function (global) {
  'use strict';
  const OBSIM = (global.OBSIM = global.OBSIM || {});

  OBSIM.VIEWS.scale = {
    render(el) {
      const S = OBSIM.S, api = OBSIM.api, { $, $$ } = OBSIM.dom;
      const dw = OBSIM.DRY_WEIGHTS;
      const charted = api.chartedQbl();

      if (!S.visual) {
        el.innerHTML = `<div class="scaleview">
          <h3>Langkah 1 — Estimasi Visual Sebelum Mengukur QBL</h3>
          <div class="callout-note"><b>Apa itu QBL (Quantitative Blood Loss)?</b> Pengukuran volume darah secara <b>objektif</b> (bukan kira-kira mata) dengan menjumlahkan isi <i>drape</i> berskala + selisih berat basah dikurangi berat kering linen (1 gram darah ≈ 1 mL).</div>
          <p>Sebelum menimbang, tebak dulu secara visual: kira-kira berapa mL darah yang sudah keluar?</p>
          <div class="total num" id="gv">350 mL</div>
          <input type="range" id="gr" min="100" max="2500" step="50" value="350" aria-label="Estimasi visual dalam mL">
          <div><button class="sbtn primary" id="lockv">Kunci Tebakan &amp; Mulai Timbang QBL</button></div>
        </div>`;
        $('#gr', el).oninput = e => { $('#gv', el).textContent = e.target.value + ' mL'; };
        $('#lockv', el).onclick = () => {
          S.visual = { guess: +$('#gr', el).value, actual: Math.round(S.loss) };
          api.log(`Estimasi visual dikunci: ${S.visual.guess} mL.`);
          api.renderView();
        };
        return;
      }

      const open = S.items.filter(i => !i.done);
      const done = S.items.filter(i => i.done);

      el.innerHTML = `<div class="scaleview">
        <h3>Jumlah Darah Terukur — QBL (Quantitative Blood Loss)</h3>
        <div class="item">
          <div><b>Total QBL Tercatat</b><small>Kantong drape berskala + seluruh linen/bengkok yang sudah ditimbang</small></div>
          <div class="total num" id="qt">${charted} mL</div>
        </div>
        <div class="dryref">
          <span>Acuan berat kering (1 g ≈ 1 mL):</span>
          <span>Pembalut bersalin <b>${dw.maternity_pad.dry} g</b></span>
          <span>· Underpad <b>${dw.underpad.dry} g</b></span>
          <span>· Bengkok <b>${dw.kidney_dish.dry} g</b></span>
        </div>
        <div class="item">
          <div><b>Drape Terkalibrasi (under-buttocks)</b><small>Dibaca langsung dari skala mL</small></div>
          <b class="num" id="dr2">${Math.round(S.drape)} mL</b>
        </div>
        ${open.map(i => `
          <div class="item">
            <div><b>${i.name}</b><small>Berat basah ${i.wet} g · berat kering ${i.dry} g</small></div>
            <button class="sbtn primary" data-w="${i.id}">Timbang</button>
          </div>`).join('')}
        ${done.map(i => `
          <div class="item">
            <div><b>${i.name}</b><small>${i.wet} g − ${i.dry} g</small></div>
            <b class="c-good num">+${i.wet - i.dry} mL ✓</b>
          </div>`).join('')}
        <div><button class="sbtn" id="scBack">Kembali ke Ruang Resusitasi</button></div>
      </div>`;

      $$('[data-w]', el).forEach(b => {
        b.onclick = () => {
          const it = S.items.find(i => i.id === b.dataset.w);
          it.done = true;
          api.mark('weigh');
          api.spendActionTime('weigh_item');
          api.log(`${it.name} ditimbang: +${it.wet - it.dry} mL.`, 'good');
          api.renderAll();
          api.renderView();
        };
      });
      $('#scBack', el).onclick = () => api.setView('bay');
    },

    update() {
      const S = OBSIM.S, { $ } = OBSIM.dom;
      if (S.visual) {
        const q = $('#qt'), d = $('#dr2');
        if (q) q.textContent = OBSIM.api.chartedQbl() + ' mL';
        if (d) d.textContent = Math.round(S.drape) + ' mL';
      }
    }
  };
})(window);
