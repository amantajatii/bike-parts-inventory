# Inventaris Stok Suku Cadang Bengkel Sepeda

Dashboard inventaris dan REST API disajikan oleh satu aplikasi Express. Deployment Week 12 memakai Amazon EC2 untuk API dan Amazon RDS for MySQL untuk penyimpanan. Setiap baris di tabel `items` mewakili satu varian suku cadang. API menampilkan `stock_status: "needs_restock"` ketika `quantity <= minimum_stock`.

- [Design brief dan diagram arsitektur](https://docs.google.com/document/d/11ljf0R_BvHFMGv99T6FbmWvjDPjCFnq1dJAj9VwFRJk/edit)

## Jalankan secara lokal

Butuh Node.js 22.9+ dan MySQL 8.0 atau 8.4 yang berjalan di komputer. Jalankan perintah dari root repository.

1. Masuk ke MySQL sebagai admin. Buat database dan akun aplikasi dengan password sendiri.

   ```sql
   CREATE DATABASE bike_inventory CHARACTER SET utf8mb4;
   CREATE USER 'bike_app'@'localhost' IDENTIFIED BY 'ganti-dengan-password';
   GRANT SELECT, INSERT, UPDATE, DELETE ON bike_inventory.* TO 'bike_app'@'localhost';
   ```

2. Impor skema dan data demo. Ganti `root` jika akun admin berbeda.

   ```sh
   mysql -u root -p bike_inventory < database/schema.sql
   mysql -u root -p bike_inventory < database/demo.sql
   ```

3. Instal dependensi, lalu isi `DB_PASSWORD` di `.env` sebelum menjalankan aplikasi.

   ```sh
   npm ci
   cp .env.example .env
   chmod 600 .env
   npm start
   ```

4. Buka dashboard di `http://127.0.0.1:8080/`. Ringkasan mencakup seluruh inventaris. Pencarian nama dan spesifikasi, kategori, serta status stok dapat dipakai bersamaan untuk menyaring tabel.

## Deployment di AWS Academy Lab

Pengujian menggunakan EC2 dan RDS MySQL yang disediakan lab. EC2 menjalankan REST API, sedangkan RDS menyimpan tabel `items` di database `bike_inventory`.

1. Buka terminal EC2 melalui EC2 Instance Connect. Hubungkan klien MySQL ke endpoint RDS dengan TLS, lalu jalankan `SELECT 1 AS connection_ok;`.
2. Buat database `bike_inventory`, impor `database/schema.sql` dan `database/demo.sql`, lalu siapkan akun aplikasi dengan izin CRUD pada database tersebut.
3. Salin proyek ke EC2 dan gunakan Node.js 22.9+. Jalankan `npm ci`, lalu salin `.env.example` ke `.env`. Isi endpoint RDS, kredensial akun aplikasi, dan path sertifikat CA RDS pada `DB_SSL_CA`.
4. Jalankan `npm start`. Dari terminal EC2 kedua, uji API dengan `curl -fsS http://127.0.0.1:8080/api/items`. Gunakan contoh CRUD di bawah untuk memverifikasi perubahan stok.

## Uji CRUD dan status restok

Jalankan perintah dari terminal terpisah. Setiap request memakai alamat lokal `127.0.0.1:8080`.

```sh
# Read. Filter berdasarkan nama, kategori, atau spesifikasi.
curl -fsS --get 'http://127.0.0.1:8080/api/items' \
  --data-urlencode 'q=700×28–32C'
```

Jika memakai data demo, respons memuat ban dalam dengan stok 3 dan batas restok 2. Untuk menguji perubahan stok tanpa mengubah data demo, tambahkan varian uji berikut.

```sh
curl -fsS -X POST 'http://127.0.0.1:8080/api/items' \
  -H 'Content-Type: application/json' \
  -d '{"name":"Ban dalam","category":"Ban dan roda","specification":"700×35–43C","quantity":3,"minimum_stock":2,"rack_location":"Rak B"}'
```

Salin `id` dari respons ke `ITEM_ID`. Stok 2 akan mengubah `stock_status` menjadi `needs_restock`.

```sh
ITEM_ID='ganti-dengan-id-dari-respons'

curl -fsS -X PUT "http://127.0.0.1:8080/api/items/$ITEM_ID" \
  -H 'Content-Type: application/json' \
  -d '{"name":"Ban dalam","category":"Ban dan roda","specification":"700×35–43C","quantity":2,"minimum_stock":2,"rack_location":"Rak B"}'

curl -fsS --get 'http://127.0.0.1:8080/api/items' \
  --data-urlencode 'q=700×35–43C'

curl -fsS -o /dev/null -w '%{http_code}\n' -X DELETE \
  "http://127.0.0.1:8080/api/items/$ITEM_ID"
```

| Metode | Endpoint | Respons sukses |
|---|---|---|
| POST | `/api/items` | `201` dan data barang baru |
| GET | `/api/items` | `200` dan daftar barang |
| PUT | `/api/items/{id}` | `200` dan data barang terbaru |
| DELETE | `/api/items/{id}` | `204` |

Untuk `POST` dan `PUT`, kirim semua field barang pada contoh JSON. `quantity` dan `minimum_stock` harus berupa bilangan bulat antara 0 dan 4.294.967.295. Nama dan spesifikasi bersama-sama mengidentifikasi varian. API mengembalikan `409` jika varian itu sudah ada dan `404` jika ID tujuan update atau delete tidak ditemukan.


## Hasil pengujian lokal

Pengujian pada 3 Desember 2026 menggunakan Node.js 22.23.5, MySQL 9.6.0 pada instance sementara dengan skema dan data demo, serta Chrome. Jalankan ulang skenario pada EC2/RDS saat deployment final. Gunakan barang uji terpisah dari stok yang akan dipakai untuk demo.

| Skenario | Hasil yang diharapkan | Hasil aktual | Status |
|---|---|---|---|
| CRUD dan pencarian API | POST 201, GET 200, PUT 200, DELETE 204. Pencarian menemukan varian lewat nama atau spesifikasi. Penghapusan ulang menghasilkan 404. | Seluruh status sesuai. Varian ditemukan lewat dua query, lalu hilang setelah dihapus. PUT dengan data yang sama tetap 200. | PASS |
| Batas restok | Stok 3 dengan minimum 2 berstatus `in_stock`. Stok 2 berstatus `needs_restock`. | Kedua status sesuai, termasuk ketika stok sama dengan minimum. | PASS |
| Input tidak valid | Stok negatif, stok bertipe string, nama kosong, JSON rusak, parameter pencarian ganda, dan ID 0 ditolak dengan 400. | Semua request mendapat 400. Jumlah varian tetap sama setelah request tulis yang ditolak. | PASS |
| Varian duplikat | POST dengan nama dan spesifikasi yang sama mendapat 409. | POST kedua mendapat 409. | PASS |
| Perlindungan SQL injection | Input pengguna diteruskan sebagai parameter query. Apostrof pada nama disimpan dan dicari sebagai teks. | Query CRUD memakai `pool.execute` dengan placeholder. Nama uji dengan apostrof tersimpan dan ditemukan lewat pencarian. | PASS untuk pemeriksaan kode dan input literal |
| Konfigurasi dan izin database | Aplikasi menolak startup saat password kosong atau file CA hilang. Akun database dibatasi pada CRUD inventaris. | Kedua konfigurasi gagal startup. `SHOW GRANTS` menunjukkan SELECT, INSERT, UPDATE, dan DELETE hanya pada `bike_inventory.*`. | PASS |
| TLS lokal | Klien dapat memakai TLS dengan CA lokal. Aplikasi menolak sertifikat yang identitasnya tidak cocok dengan alamat koneksi. | Klien MySQL mengonfirmasi cipher `TLS_AES_128_GCM_SHA256` dengan `VERIFY_CA`. Aplikasi menolak sertifikat bawaan MySQL saat terhubung lewat alamat loopback. Koneksi aplikasi dengan TLS dan identitas yang cocok masih perlu diuji pada RDS. | PASS untuk pemeriksaan lokal |
| Proses berhenti dan pulih | Endpoint tidak dapat diakses saat proses berhenti. Setelah dijalankan kembali, perubahan stok masih tersimpan. | Request gagal saat proses berhenti. Setelah restart, pencarian mengembalikan varian dan status restok yang sama. | PASS |
| Dashboard di Chrome | Tambah, edit, hapus, filter gabungan, hasil kosong, dan percobaan ulang bekerja. Halaman muat di lebar 375 px. | Semua alur berhasil diotomasi. Halaman tidak melebar pada 375 px dan tabel bisa digulir secara horizontal. | PASS |
| Dependensi produksi | `npm audit --omit=dev` melaporkan hasil pemindaian. | 0 kerentanan dilaporkan pada tanggal pengujian. | PASS |

### Bukti yang perlu diambil saat pengujian AWS

- Dashboard dengan ringkasan, tabel, dan hasil filter. Tampilkan satu varian uji sebelum dan sesudah mencapai batas restok.
- Respons API untuk input tidak valid dan varian duplikat.
- Koneksi aplikasi ke RDS dengan CA serta verifikasi identitas aktif. Tampilkan hasil pemeriksaan TLS dan izin akun tanpa menampilkan password atau isi `.env`.
- Endpoint sebelum proses dihentikan, kegagalan request saat proses berhenti, serta varian yang sama setelah proses kembali berjalan.
- AWS Console untuk EC2, RDS, dan aturan jaringan yang benar-benar digunakan. Pakai konfigurasi tersebut untuk memperbarui diagram as-built.
