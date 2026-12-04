# Inventaris Stok Suku Cadang Bengkel Sepeda

Dashboard untuk mencatat stok suku cadang, mencari barang berdasarkan nama dan spesifikasi, serta melihat lokasi rak. Dashboard dan REST API berjalan dalam satu aplikasi Express. Setiap baris pada tabel `items` mewakili satu varian. Barang perlu restok saat jumlah stok kurang dari atau sama dengan stok minimum.

## Arsitektur as-built

Deployment diuji di AWS Academy Lab pada 4 Desember 2026 dengan commit aplikasi `696265f`. Browser di Mac mengakses dashboard melalui SSH tunnel. Dashboard dan REST API memakai origin yang sama.

![Arsitektur as-built: browser Mac ke Express di EC2 lewat SSH tunnel, lalu MySQL di RDS melalui TLS](assets/architecture.drawio.png)

| Layanan | Peran dan trade-off |
|---|---|
| Amazon EC2 | Instance `MonolithicAppServer` menjalankan Express dengan Node.js 22. Satu proses cukup untuk menyajikan dashboard dan API. Runtime, pembaruan OS, dan proses aplikasi perlu dikelola di instance. |
| Amazon RDS for MySQL | Instance `supplierdb` menyimpan data inventaris secara terpisah dari proses Express. RDS mengurangi pekerjaan pengelolaan MySQL, dengan biaya layanan serta konfigurasi jaringan dan TLS. |

Express hanya mendengarkan pada loopback EC2. Akses demo memakai port lokal `8081` dan bergantung pada sesi SSH serta ketersediaan lab. Aplikasi memakai akun MySQL khusus inventaris dengan izin CRUD. Kredensial disimpan dalam `.env` pada EC2.

## Setup lokal

Setup lokal memerlukan Node.js 22.9+ dan MySQL 8.0 atau 8.4. Contoh menggunakan root repositori sebagai direktori kerja.

1. Database dan akun aplikasi dibuat melalui sesi MySQL admin lokal.

   ```sql
   CREATE DATABASE bike_inventory CHARACTER SET utf8mb4;
   CREATE USER 'bike_app'@'127.0.0.1' IDENTIFIED BY 'ganti-dengan-password';
   GRANT SELECT, INSERT, UPDATE, DELETE ON bike_inventory.* TO 'bike_app'@'127.0.0.1';
   ```

2. Skema dan data demo diimpor menggunakan akun admin lokal. Contoh menggunakan akun `root`.

   ```sh
   mysql -u root -p bike_inventory < database/schema.sql
   mysql -u root -p bike_inventory < database/demo.sql
   ```

3. Dependensi dipasang dari lockfile. Variabel `DB_PASSWORD` di `.env` berisi password akun aplikasi lokal sebelum proses dimulai.

   ```sh
   npm ci
   test -f .env || install -m 600 .env.example .env
   nano .env
   npm start
   ```

4. Dashboard tersedia di `http://127.0.0.1:8080/`. Ringkasan mencakup seluruh inventaris. Pencarian nama dan spesifikasi, kategori, serta status stok dapat dipakai bersamaan untuk menyaring tabel.

## Deployment di AWS Academy Lab

### 1. Prasyarat EC2 dan RDS

Deployment memakai sesi lab aktif di region `us-east-1`, dengan `MonolithicAppServer` berstatus **Running** dan `supplierdb` berstatus **Available**. Endpoint database tercantum di tab **Connectivity & security** RDS. Kedua resource disediakan oleh lab.

Deployment memakai database `bike_inventory` dan akun aplikasi yang sudah dibuat pada tahap sebelumnya. Pada setup baru, database dan akun khusus dengan izin `SELECT`, `INSERT`, `UPDATE`, dan `DELETE` pada `bike_inventory.*` disiapkan sebelum impor `database/schema.sql`. `database/demo.sql` dapat dimuat sebagai data awal pada database kosong.

### 2. Setup aplikasi di EC2

Pemasangan dilakukan dari terminal EC2 sebagai pengguna `ubuntu` melalui EC2 Instance Connect atau SSH.

```sh
git clone https://github.com/amantajatii/bike-parts-inventory.git ~/bike-inventory-final
cd ~/bike-inventory-final
git rev-parse --short HEAD

# Node.js 22 dipasang terpisah pada instance lab ini.
export PATH="$HOME/.local/opt/bike-node22/bin:$PATH"
node -v
npm ci
```

Checkout yang sudah ada dapat diperbarui dengan `git pull --ff-only origin main`. Pengaturan `PATH` berlaku pada sesi terminal tempat variabel tersebut diekspor.

CA bundle untuk koneksi RDS tersedia dari AWS.

```sh
curl -fsS https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem \
  -o "$HOME/global-bundle.pem"
```

Konfigurasi deployment berasal dari `.env.example`. Variabel `DB_HOST` berisi hostname RDS, `DB_PORT=3306`, dan `DB_NAME=bike_inventory`. Kredensial akun aplikasi disimpan di `DB_USER` dan `DB_PASSWORD`. Konfigurasi yang digunakan adalah `DB_SSL_CA=/home/ubuntu/global-bundle.pem`, `HOST=127.0.0.1`, dan `PORT=8080`.

```sh
test -f .env || install -m 600 .env.example .env
nano .env
npm start
```

Aplikasi memeriksa akses ke tabel `items` sebelum membuka port. Saat `DB_SSL_CA` diisi, klien MySQL memakai CA tersebut untuk memvalidasi sertifikat dan identitas server. Verifikasi identitas sertifikat memakai hostname endpoint RDS.

Halaman dan API dapat diverifikasi dari terminal EC2 kedua.

```sh
curl -fsS -o /dev/null -w 'Dashboard HTTP %{http_code}\n' http://127.0.0.1:8080/
curl -fsS http://127.0.0.1:8080/api/items
```

### 3. Akses dashboard melalui SSH tunnel

SSH tunnel berjalan di Mac selama sesi demo. Contoh di bawah memakai placeholder untuk path private key dan alamat publik instance EC2.

```sh
chmod 400 /path/to/lab-key.pem
ssh -N -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:8081:127.0.0.1:8080 \
  -i /path/to/lab-key.pem ubuntu@PUBLIC_IP_EC2
```

Selama tunnel aktif, dashboard dapat diakses di `http://127.0.0.1:8081/` dari browser Mac. Dashboard tetap berjalan di EC2 dan data tetap tersimpan di RDS.

## Endpoint API

| Metode | Endpoint | Respons sukses |
|---|---|---|
| GET | `/api/items` | `200` dan daftar barang. Parameter opsional `q` mencari nama, spesifikasi, atau kategori. |
| POST | `/api/items` | `201` dan data barang baru. |
| PUT | `/api/items/{id}` | `200` dan data barang terbaru. |
| DELETE | `/api/items/{id}` | `204` tanpa body. |

POST dan PUT menerima JSON berisi `name`, `category`, `specification`, `quantity`, `minimum_stock`, dan `rack_location`. Kedua field stok harus berupa bilangan bulat antara 0 dan 4.294.967.295. API mengembalikan `400` untuk input tidak valid, `409` untuk kombinasi nama dan spesifikasi yang sudah ada, dan `404` jika ID tujuan update atau delete tidak ditemukan. Nilai `stock_status` hasil perhitungan adalah `needs_restock` saat `quantity <= minimum_stock`, atau `in_stock` untuk stok di atas minimum.

## Uji CRUD dan status restok

Contoh berikut memakai port `8080` dari komputer yang menjalankan Express, termasuk terminal EC2 pada deployment AWS. Dari Mac melalui tunnel, port yang dipakai adalah `8081`.

```sh
# Read. Filter berdasarkan nama, kategori, atau spesifikasi.
curl -fsS --get 'http://127.0.0.1:8080/api/items' \
  --data-urlencode 'q=700×28–32C'
```

Query pertama mencari varian berdasarkan spesifikasi. Skenario perubahan stok menggunakan barang uji dengan kombinasi nama dan spesifikasi yang belum ada di inventaris.

```sh
curl -fsS -X POST 'http://127.0.0.1:8080/api/items' \
  -H 'Content-Type: application/json' \
  -d '{"name":"Ban dalam","category":"Ban dan roda","specification":"700×35–43C","quantity":3,"minimum_stock":2,"rack_location":"Rak B"}'
```

`ITEM_ID` pada contoh berikut berisi nilai `id` dari respons POST. Stok 2 akan mengubah `stock_status` menjadi `needs_restock`.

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

## Hasil pengujian di AWS

Pengujian dilakukan pada 4 Desember 2026 dari terminal EC2 dan dashboard yang dibuka di Mac lewat SSH tunnel. Screenshot dan rekaman pengujian disiapkan sebagai lampiran terpisah.

| Skenario | Hasil yang diharapkan | Hasil aktual | Status |
|---|---|---|---|
| Deployment dan baca data | Halaman dan API dapat diakses dari EC2. Dashboard Mac menampilkan data yang sama lewat tunnel. | Halaman di EC2 mengembalikan HTTP 200, aset `dashboard.js` cocok dengan checkout `696265f`, dan API serta dashboard menampilkan 3 varian. | PASS |
| Tambah, edit, dan hapus | Penambahan menaikkan jumlah varian. Stok yang turun dari 3 menjadi 2 dengan minimum 2 memicu restok. Penghapusan mengembalikan jumlah varian semula. | Varian uji muncul, statusnya berubah dari **Stok cukup** ke **Perlu restok**, dan daftar kembali ke 3 varian setelah penghapusan. | PASS |
| Duplikat | Kombinasi nama dan spesifikasi yang sudah ada ditolak. Jumlah varian tetap sama. | Dashboard menampilkan pesan duplikat dan jumlah varian tetap 3. | PASS |
| Proses berhenti dan pulih | Dashboard tidak bisa diakses ketika Express berhenti. Setelah proses kembali berjalan, barang uji dan perubahan stok masih tersedia. | Browser menampilkan kegagalan koneksi selama penghentian. Sesudah restart, barang uji masih ada dengan stok 2 dan status **Perlu restok**. | PASS |
| TLS EC2 ke RDS | Klien MySQL dari EC2 memvalidasi sertifikat dan identitas server serta berhasil membaca inventaris. | Sesi uji `mysql2` dengan CA RDS, `rejectUnauthorized: true`, dan `verifyIdentity: true` melaporkan cipher `TLS_AES_256_GCM_SHA384` dan membaca 3 varian. | PASS |

## Hasil pengujian lokal

Pengujian pada 3 Desember 2026 menggunakan Node.js 22.23.5, MySQL 9.6.0 pada instance sementara dengan skema dan data demo, serta Chrome.

| Skenario | Hasil yang diharapkan | Hasil aktual | Status |
|---|---|---|---|
| CRUD dan pencarian API | POST 201, GET 200, PUT 200, DELETE 204. Pencarian menemukan varian lewat nama atau spesifikasi. Penghapusan ulang menghasilkan 404. | Seluruh status sesuai. Varian ditemukan lewat dua query, lalu hilang setelah dihapus. PUT dengan data yang sama tetap 200. | PASS |
| Batas restok | Stok 3 dengan minimum 2 berstatus `in_stock`. Stok 2 berstatus `needs_restock`. | Kedua status sesuai, termasuk ketika stok sama dengan minimum. | PASS |
| Input tidak valid | Stok negatif, stok bertipe string, nama kosong, JSON rusak, parameter pencarian ganda, dan ID 0 ditolak dengan 400. | Semua request mendapat 400. Jumlah varian tetap sama setelah request tulis yang ditolak. | PASS |
| Varian duplikat | POST dengan nama dan spesifikasi yang sama mendapat 409. | POST kedua mendapat 409. | PASS |
| Perlindungan SQL injection | Input pengguna diteruskan sebagai parameter query. Apostrof pada nama disimpan dan dicari sebagai teks. | Query CRUD memakai `pool.execute` dengan placeholder. Nama uji dengan apostrof tersimpan dan ditemukan lewat pencarian. | PASS untuk pemeriksaan kode dan input literal |
| Konfigurasi dan izin database | Aplikasi menolak startup saat password kosong atau file CA hilang. Akun database dibatasi pada CRUD inventaris. | Kedua konfigurasi gagal startup. `SHOW GRANTS` menunjukkan SELECT, INSERT, UPDATE, dan DELETE hanya pada `bike_inventory.*`. | PASS |
| TLS lokal | Klien dapat memakai TLS dengan CA lokal. Aplikasi menolak sertifikat yang identitasnya tidak cocok dengan alamat koneksi. | Klien MySQL mengonfirmasi cipher `TLS_AES_128_GCM_SHA256` dengan `VERIFY_CA`. Aplikasi menolak sertifikat bawaan MySQL saat terhubung lewat alamat loopback. | PASS untuk pemeriksaan lokal |
| Proses berhenti dan pulih | Endpoint tidak dapat diakses saat proses berhenti. Setelah dijalankan kembali, perubahan stok masih tersimpan. | Request gagal saat proses berhenti. Setelah restart, pencarian mengembalikan varian dan status restok yang sama. | PASS |
| Dashboard di Chrome | Tambah, edit, hapus, filter gabungan, hasil kosong, dan percobaan ulang bekerja. Halaman muat di lebar 375 px. | Semua alur berhasil diotomasi. Halaman tidak melebar pada 375 px dan tabel bisa digulir secara horizontal. | PASS |
| Dependensi produksi | `npm audit --omit=dev` melaporkan hasil pemindaian. | 0 kerentanan dilaporkan pada tanggal pengujian. | PASS |

## Cleanup

1. Barang uji dihapus setelah bukti pengujian disimpan.
2. Proses inventaris dan SSH tunnel dihentikan menggunakan `Ctrl+C` di terminal masing-masing.
3. Setelah screenshot, log, dan rekaman tersimpan, sesi diakhiri melalui **End Lab** di AWS Academy. EC2 `MonolithicAppServer`, RDS `supplierdb`, dan resource bawaan lainnya tetap dikelola lab. Cleanup manual berlaku untuk resource tambahan milik proyek jika ada.
