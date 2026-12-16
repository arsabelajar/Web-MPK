# DESIGN.md — MPK MAN 1 JEMBER

## Brand Identity & Direction
Web MPK MAN 1 JEMBER adalah portal resmi Majelis Perwakilan Kelas (lembaga legislatif siswa) di MAN 1 Jember. Desain harus terasa seperti **dokumen kelembagaan dan ruang aspirasi siswa yang berwibawa, rapi, dan membumi**, bukan template SaaS atau landing page buatan AI.

- **Page Kind:** Portal Lembaga Legislatif Siswa (Portofolio + Kotak Saran Anonim + Papan Transparansi Jawaban)
- **Audience:** Siswa, pengurus kelas, pembina, dan pengurus MPK MAN 1 Jember
- **Visual Language:** Editorial Kelembagaan & Kertas Musyawarah (*Warm Paper + Deep Crimson Editorial*), dengan garis tegas, tipografi editorial yang berwibawa, dan tata letak asimetris yang terstruktur.
- **Dial:** `ENERGY 2 / RHYTHM 3 / MOTION 1`
  - **ENERGY 2 (Balanced):** Berwibawa dan tegas lewat kontras merah tua dan kertas gading hangat, tanpa efek glow atau neon berlebihan.
  - **RHYTHM 3 (Varied):** Tiap section pada Halaman 1 memiliki komposisi berbeda (Hero split editorial berbingkai garis, Profil & Visi-Misi dalam tata letak dua kolom asimetris, Struktur 4 Komisi dalam daftar bernomor editorial, Program Kerja dengan 1 program unggulan penuh + 2 program pendamping, serta penutup CTA yang ringkas).
  - **MOTION 1 (Calm):** Hanya transisi hover/focus yang halus dan transisi perpindahan halaman/modal yang singkat, menghormati `prefers-reduced-motion: reduce`.

## Color Palette (Capped: 2 Core + 1 Accent + Neutrals)
- **Core 1 — Deep Crimson (`#8B1A1A` / hover `#6E1212` / dark `#3F0B0B`):** Identitas utama MPK MAN 1 Jember. Digunakan untuk aksi primer, penanda aktif, dan aksen struktural utama.
- **Core 2 — Warm Ivory Paper (`#FAF8F5` / surface `#FFFFFF` / subtle `#F3EFEA`):** Latar utama bernuansa kertas dokumen resmi agar nyaman dibaca dan jauh dari kesan template abu-abu dingin.
- **Accent — Burnished Gold (`#B45309` / light `#FEF3C7`):** Aksen terbatas untuk penanda status "Sedang Ditinjau", peran Admin, dan detail garis kehormatan kelembagaan.
- **Neutrals — Ink & Slate (`#1C1917` teks utama, `#44403C` teks sekunder, `#57534E` metadata dengan kontras >= 4.5:1, `#E7E2DA` garis batas).**
- Warna tambahan di luar palet (indigo, pink, sky-blue, yellow-red gradient text) dihapus agar konsisten dengan batas R-29.

## Typography
- **Display / Headings:** `'Georgia', 'Times New Roman', serif` untuk judul utama, judul section, dan kutipan falsafah agar bernuansa piagam/kelembagaan legislatif yang resmi dan tahan waktu (100% offline-ready tanpa CDN eksternal).
- **Body & UI Controls:** `'Segoe UI', 'Liberation Sans', 'Noto Sans', system-ui, sans-serif` untuk keterbacaan optimal pada formulir, daftar aspirasi, dan navigasi.
- **Ticket / Code ID:** `'Consolas', 'Liberation Mono', monospace` khusus hanya untuk kode tiket (`#MPK-xxxx`) dan penghitung karakter, bukan untuk judul atau dekorasi.

## Structural & Component Rules
- **Border Radius:** Skala terkendali (`4px` untuk tag/input/tombol kecil, `8px` untuk tombol/kartu standar, `12px` untuk modal/form utama). Tidak ada kartu `24px` atau pill `9999px` di mana-mana.
- **Elevation & Blur:** Permukaan datar dengan garis batas `1px solid #E7E2DA` sebagai default. Shadow hanya dipakai pada elemen melayang (modal dan toast). `backdrop-filter` hanya pada backdrop modal (1 elemen).
- **No Decorative Emoji / No Decorative Arrows:** Hapus seluruh emoji dari label UI dan hapus panah `→` dekoratif. Gunakan ikon SVG fungsional yang konsisten dengan `aria-hidden="true"`.
- **Accessibility:** Satu `<h1>` per halaman aktif (atau `<h1>` utama di hero dengan heading section `<h2>`/`<h3>` berurutan), `:focus-visible` yang jelas di semua kontrol, target sentuh minimal `44px`, dan kontras minimal WCAG AA 4.5:1.
