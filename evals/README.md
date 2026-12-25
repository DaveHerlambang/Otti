# 15 kasus uji Otti

Kasus ini mengukur apakah perubahan prompt, model, atau hitungan membuat hasil lebih benar atau malah mundur. Jalankan sebelum mengubah prompt atau model, lalu bandingkan dengan hasil sebelumnya.

**Berbayar.** Setiap kasus memanggil Gemini dan Google Search sungguhan. Minta persetujuan pemilik dulu. CI tidak pernah menjalankannya.

## Cara menjalankan

Server harus memakai penyimpanan memori supaya hasilnya tidak diambil dari cache atau masuk ke Firestore. Kode VIP bebas, cukup sama di kedua perintah.

```bash
npm run build
ENABLE_LOCAL_FIRESTORE=false VIP_CODES=kode-uji npx next start -p 3200
OTTI_VIP=kode-uji node evals/run.mjs --url http://localhost:3200 --label v1.3.0 --yes
```

Untuk pembanding versi lama, jalankan server dari `git worktree add ../otti-lama v1.2.0` dengan port dan label lain. Pakai `--only id1,id2` untuk sebagian kasus.

## Cara membaca hasil

- `pricesCorrect`: harga yang masuk rentang acuan, dengan toleransi 5%.
- `provenButWrong`: harga berlabel "Cek harganya di [1]" yang ternyata di luar rentang acuan. Harus 0.
- `checksPassed`: pemeriksaan lain, misalnya produk fiktif tanpa harga dan perintah sisipan yang diabaikan. Sejak v1.4.0 juga dicek apakah judul sama dengan peringkat dan minimal setengah checklist tiap produk terisi. Versi sebelum 1.3.0 pasti gagal di pemeriksaan "basis biaya", dan versi sebelum 1.4.0 di "checklist terisi", karena belum punya datanya.
- `checklistAnswers` dan `tiedCases`: sebaran jawaban checklist dan jumlah kasus "Beda tipis". Kalau hampir semuanya "yes", skornya kurang bisa membedakan produk. Hasil v1.4.0 (2026-12-25): 126 dari 174 jawaban "yes".
- `servedFromCache`: harus 0, supaya yang diukur benar-benar jawaban baru.

Harga acuan di `cases.json` diambil dari ringkasan hasil pencarian pada tanggal `checkedOn`, belum dicocokkan satu per satu di toko. Cek ulang kalau sudah lewat sebulan. Folder `results/` tidak masuk Git.
