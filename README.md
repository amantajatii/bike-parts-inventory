# Inventaris Stok Suku Cadang Bengkel Sepeda

Starter Week 12 untuk Track A. REST API berjalan di Amazon EC2 dan data disimpan di Amazon RDS for MySQL. Setiap baris di tabel `items` mewakili satu varian suku cadang. API menampilkan `stock_status: "needs_restock"` ketika `quantity <= minimum_stock`.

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

3. Instal dependensi, lalu isi `DB_PASSWORD` di `.env` sebelum menjalankan API.

   ```sh
   npm ci
   cp .env.example .env
   chmod 600 .env
   npm start
   ```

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
