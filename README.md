# OB-SIM PPH — Simulasi Klinis Interaktif Perdarahan Pascapartus (IGD / Resusitasi)

**OB-SIM PPH** adalah *serious game* simulasi klinis interaktif berbasis HTML5/Canvas (2.5D pixel-art + prosedur medis anatomis) yang dirancang untuk melatih mahasiswa kedokteran, dokter umum, PPDS Kedokteran Emergensi (EM), dan PPDS Obstetri & Ginekologi dalam penatalaksanaan **Perdarahan Pascapartus (Postpartum Hemorrhage / PPH)** di ruang resusitasi IGD.

> **Live Demo (GitHub Pages):** `https://alr-clinicaltools.github.io/Emergency-OB-SIM-Post-Partum-Hemorrhage/` *(aktif setelah GitHub Pages diaktifkan pada branch `main`)*

---

## Fitur Utama

- **Tampilan Ruang Resusitasi IGD 2.5D (Pixel-Art Semi-Chibi):**
  - 4 status visual pasien dinamis (*Stabil*, *Gelisah & Nyeri*, *Syok Hipovolemik*, *Kritis / Penurunan Kesadaran*).
  - Tim resusitasi interaktif (*Dokter Jaga*, *Bidan*, *Perawat*, serta *Konsulen Obsgyn* yang hadir setelah aktivasi `Panggil bantuan`).
  - Animasi prosedur bedside real-time: oksigen NRM, jalur IV + bolus cairan/produk darah, kateter urin Foley, masase fundus, selimut penghangat (*warmer*), NASG, dan kompresi aorta abdominalis.
  - Monitor hemodinamik (EKG, SpO₂ pleth, TD, RR), *drape* terkalibrasi, serta tabel **MEOWS** (*Modified Early Obstetric Warning System*).
- **Bundel E-MOTIVE & Pengukuran Darah Objektif (QBL):**
  - Pelacakan otomatis komponen **E-MOTIVE** (*Early detection*, *Massage*, *Oxytocics*, *TXA*, *IV fluids*, *Examination & Escalation*) dalam jendela 15 menit.
  - Simulasi **Timbangan QBL** (*Quantitative Blood Loss*): estimasi visual awal dilanjutkan penimbangan objektif dengan berat kering referensi (*pembalut bersalin* 17 g, *underpad* 68 g, *bengkok* 141 g) + volume *drape* terkalibrasi.
- **Tampilan Prosedur Interaktif:**
  - **Inspekulo 360°:** POV spekulum bivalve (*cocor bebek*) dengan akumulasi darah dinamis sesuai laju perdarahan aktif (*Kasa Tekan / Usap*), pemeriksaan serviks 360° dengan *ring forceps*, klem *bridging* atraumatik, penjahitan definitif (*mulai dari atas apeks*), dan kontrol *Zoom In/Out*.
  - **KBI (Kompresi Bimanual Interna):** Ilustrasi sagital berlapis dengan animasi kepalan tangan internal di forniks anterior, tangan eksternal di belakang fundus, indikator tekanan target (100–120 mmHg), dan *Zoom In/Out*.
  - **POCUS / USG Bedside:** Pandangan sagital kavum uteri (kosong / sisa jaringan plasenta / bekuan) dan RUQ.
- **Mode Belajar & Mode Waktu Fleksibel:**
  - **Mode Belajar (ON/OFF):** Panduan langkah demi langkah ramah non-Obsgyn dengan panah penunjuk interaktif dan **📖 Kamus & Pedoman** bawaan.
  - **Mode Aksi (Default) vs Real-time:** Setiap tindakan klinis mengonsumsi waktu simulasi yang realistis (dengan percepatan delegasi paralel setelah `Panggil bantuan`), atau dapat dialihkan ke mode *Real-time*.
- **Debrief OSCE 10 Poin:** Evaluasi terstruktur meliputi deteksi dini, kelengkapan bundel E-MOTIVE, keakuratan diagnosis **4T** (*Tone, Trauma, Tissue, Thrombin*), keselamatan obat (kontraindikasi ergometrin/karboprost), dan poin pembelajaran klinis.

---

## Kasus Klinis (Mencakup Seluruh 4T)

| Kasus | Etiologi (4T) | Skenario Ringkas |
| :--- | :--- | :--- |
| **Kasus 01** | `TONE + TISSUE` | Ny. R (29 th, G2P2A0) — Perdarahan pascapartus spontan setelah induksi oksitosin & makrosomia; fundus lembek (*boggy*), kandung kemih penuh, dan retensi sisa kotiledon plasenta. |
| **Kasus 02** | `TRAUMA` | Ny. S (26 th, G1P1A0) — Perdarahan merah terang kontinu pascaekstraksi vakum dengan fundus keras berkontraksi baik; laserasi serviks jam 3 & robekan dinding vagina kiri. |
| **Kasus 03** | `THROMBIN + TONE` | Ny. M (37 th, G4P4A0) — Pasien rujukan solusio plasenta dengan syok hipovolemik, hipotermia, koagulopati konsumtif (fibrinogen < 200 mg/dL), dan atonia sekunder (*uterus Couvelaire*). |

---

## Cara Menjalankan

### 1. Langsung Offline (Tanpa Server / Internet)
1. Unduh atau clone repositori ini.
2. Buka `index.html` (Halaman Utama), `sim.html` (Kokpit Desktop/Tablet), atau `mobile.html` (Versi Smartphone) langsung di browser modern.
3. Seluruh aset gambar simulasi telah tertanam (*embedded*) di `data/sprites.js` sehingga berjalan 100% offline via `file://` tanpa error CORS.

### 2. Via GitHub Pages (Online — Desktop & Smartphone)
- **Halaman Utama (Homepage):** `https://alr-clinicaltools.github.io/Emergency-OB-SIM-Post-Partum-Hemorrhage/`
- **Versi Utama (Desktop / Tablet):** `https://alr-clinicaltools.github.io/Emergency-OB-SIM-Post-Partum-Hemorrhage/sim.html`
- **Versi Mobile Optimized (HP):** `https://alr-clinicaltools.github.io/Emergency-OB-SIM-Post-Partum-Hemorrhage/mobile.html`

---

## Struktur Proyek

```text
OB-SIM-PPH/
├── index.html              # Halaman Utama (tema ALR-ClinicalTools // EM EduGames + logo IREM & Prodi EM UI)
├── sim.html                # Simulator Utama (kokpit 3 kolom untuk Desktop / Tablet)
├── mobile.html             # Simulator Versi Mobile Optimized (khusus HP portrait & landscape)
├── css/
│   ├── style.css           # Styling HUD klinis utama & indikator Mode Belajar
│   └── mobile.css          # Layout mobile-first (sticky TTV strip, bottom nav, sheet pengaturan)
├── data/
│   ├── clinical-rules.js   # Single source of truth: dosis, ambang E-MOTIVE, MEOWS, QBL, 3 kasus
│   └── sprites.js          # Aset visual base64 (offline-safe)
├── js/
│   ├── engine.js           # Mesin fisiologi, E-MOTIVE, MEOWS, Mode Aksi, Mode Belajar, Debrief OSCE
│   └── views/
│       ├── bay.js          # Ruang Resusitasi IGD 2.5D & animasi bedside
│       ├── speculum.js     # Pemeriksaan Inspekulo 360°, klem bridging & jahit repair
│       ├── kbi.js          # Simulasi Kompresi Bimanual Interna berlapis
│       ├── usg.js          # POCUS / USG bedside
│       └── scale.js        # Estimasi visual & Timbangan QBL objektif
└── assets/                 # Logo IREM & Prodi EM UI, sprite pasien, tim medis, dan plat KBI
```

---

## Referensi Klinis

- Coomarasamy et al., *Lancet* 2026;408:83–92 (E-MOTIVE)
- SOGC Clinical Practice Guideline No. 431 (2022)
- Tasillo & Healy, *Emerg Med Clin N Am* 2026;44:745–757
- *Clinical Advisor*, Postpartum Hemorrhage chapter
- dr. Yudianto Budi Saroyo, *Estimasi Perdarahan & MEOWS*, RS Hermina Ciledug, 12 Maret 2025

---

## Disclaimer

> Model fisiologi dalam simulasi ini bersifat **ilustratif** dan **belum tervalidasi secara klinis**. Gunakan semata-mata untuk latihan edukasi; selalu ikuti protokol PPH, uterotonik, dan transfusi masif institusi Anda.
