# Line builder produksi

Builder layout line produksi 3D di browser. Ukuran disimpan sebagai milimeter bulat, jadi panjang barang + rel selalu sama persis dengan panjang line.

![Tampilan](docs/tampilan.jpg)

## Fitur

- Line dengan panjang pasti: taruh meja 2 m di line 5 m, relnya otomatis jadi 3 m.
- Jig custom di atas meja: bentuk sarang, ukuran produk, klem, pin, warna.
- Impor layout CAD: DWG dan DXF dibaca langsung dari koordinatnya.
- Simulasi aliran, daftar potong rel, ekspor GLB, DXF, CSV, PNG, dan JSON.
- Foto barang dan screenshot layout jadi 3D memakai AI (lihat catatan di bawah).

## Menjalankan

Tidak perlu build. Halamannya memakai ES module, jadi harus lewat server lokal, bukan dibuka langsung dari file:

```bash
python3 -m http.server 8000
```

Lalu buka http://localhost:8000.

**Catatan AI:** fitur foto dan screenshot memakai Claude lewat `window.claude`, yang hanya ada saat halaman dibuka sebagai artifact di claude.ai. Di server sendiri atau GitHub Pages, fitur itu mati dan sisanya tetap jalan.

## Isi

| File | Isi |
| --- | --- |
| `model.js` | Hitungan presisi: segmen, posisi, tabrakan, daftar potong |
| `parts.js` | Bentuk 3D dan format model untuk AI |
| `cad.js` | Impor DWG, DXF, dan screenshot layout |
| `export.js` | Penulis DXF dan ZIP |
| `presets.js` | Model siap pakai |
| `app.js`, `index.html` | Antarmuka |

Tes hitungan presisi:

```bash
node test/presisi.mjs
```

## Lisensi pihak ketiga

- [Three.js](https://threejs.org), MIT: `lib/THREE-LICENSE.txt`
- [acad-ts](https://github.com/node-projects/acad-ts), MIT: `lib/ACAD-TS-LICENSE.txt`
- Contoh di `samples/` diolah dari [factory-layout-generator](https://github.com/kaisalhasan01/factory-layout-generator), MIT: `samples/FACTORY-LAYOUT-GENERATOR-LICENSE.txt`
