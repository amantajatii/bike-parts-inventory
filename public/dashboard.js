'use strict';

const byId = (id) => document.getElementById(id);
const editor = byId('editor');
const form = byId('item-form');
const fields = byId('fields');
const save = byId('save');
const search = byId('search');
const category = byId('category');
const stock = byId('stock');
const status = byId('status');
const number = new Intl.NumberFormat('id-ID');
const textFields = ['name', 'category', 'specification', 'rack_location'];
let items = [];
let selected;
let deleting = false;
let saving = false;
let notice = '';

async function request(path = '', options) {
  let response;
  try {
    response = await fetch('/api/items' + path, { cache: 'no-store', ...options });
  } catch {
    throw new Error('Koneksi terputus. Periksa koneksi lalu coba lagi.');
  }
  if (response.status === 204) return;
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new Error(data?.error ?? 'Server mengirim respons yang tidak dapat diproses.');
  }
  return data;
}

function render() {
  const term = search.value.trim().toLocaleLowerCase('id');
  const visible = items.filter((item) =>
    (!term || [item.name, item.specification].some((value) => value.toLocaleLowerCase('id').includes(term))) &&
    (!category.value || item.category === category.value) &&
    (!stock.value || item.stock_status === stock.value),
  );
  byId('table-wrap').hidden = visible.length === 0;
  const count = visible.length
    ? `Menampilkan ${number.format(visible.length)} dari ${number.format(items.length)} varian.`
    : items.length ? 'Tidak ada barang yang cocok dengan filter.' : 'Inventaris masih kosong.';
  status.textContent = [notice, count].filter(Boolean).join(' ');
  byId('items').replaceChildren(...visible.map((item) => {
    const row = document.createElement('tr');
    const name = row.insertCell();
    const title = document.createElement('strong');
    const spec = document.createElement('small');
    title.textContent = item.name;
    spec.textContent = item.specification;
    name.append(title, spec);
    for (const value of [item.category, item.rack_location, number.format(item.quantity), number.format(item.minimum_stock)]) {
      row.insertCell().textContent = value;
    }
    const low = item.stock_status === 'needs_restock';
    const badge = document.createElement('span');
    badge.className = low ? 'badge low' : 'badge';
    badge.textContent = low ? 'Perlu restok' : 'Stok cukup';
    row.insertCell().append(badge);
    const actions = document.createElement('div');
    actions.className = 'actions';
    for (const [label, remove] of [['Edit', false], ['Hapus', true]]) {
      const button = document.createElement('button');
      button.textContent = label;
      button.setAttribute('aria-label', `${label} ${item.name}, ${item.specification}`);
      button.addEventListener('click', () => openEditor(item, remove));
      actions.append(button);
    }
    row.insertCell().append(actions);
    return row;
  }));
}

async function load() {
  status.textContent = 'Memuat inventaris…';
  byId('retry').hidden = true;
  byId('table-wrap').hidden = true;
  for (const control of [byId('add'), search, category, stock]) control.disabled = true;
  for (const id of ['variants', 'units', 'restock']) byId(id).textContent = '—';
  try {
    items = await request();
    const currentCategory = category.value;
    const categories = [...new Set(items.map((item) => item.category))].sort((a, b) => a.localeCompare(b, 'id'));
    category.replaceChildren(new Option('Semua kategori', ''), ...categories.map((value) => new Option(value)));
    category.value = categories.includes(currentCategory) ? currentCategory : '';
    byId('categories').replaceChildren(...categories.map((value) => new Option(value)));
    byId('variants').textContent = number.format(items.length);
    byId('units').textContent = number.format(items.reduce((total, item) => total + item.quantity, 0));
    byId('restock').textContent = number.format(items.filter((item) => item.stock_status === 'needs_restock').length);
    for (const control of [byId('add'), search, category, stock]) control.disabled = false;
    render();
  } catch (error) {
    status.textContent = [notice, error.message].filter(Boolean).join(' ');
    byId('retry').hidden = false;
  }
}

function openEditor(item, remove = false) {
  selected = item;
  deleting = remove;
  form.reset();
  byId('form-error').hidden = true;
  byId('editor-title').textContent = remove ? 'Hapus barang' : item ? 'Edit barang' : 'Tambah barang';
  fields.hidden = remove;
  for (const input of fields.querySelectorAll('input')) {
    input.disabled = remove;
    input.value = item?.[input.name] ?? '';
  }
  const message = byId('delete-message');
  message.hidden = !remove;
  if (remove) message.textContent = `Hapus ${item.name} (${item.specification}) dari inventaris?`;
  save.textContent = remove ? 'Hapus barang' : 'Simpan';
  save.className = remove ? 'danger' : 'primary';
  editor.showModal();
  if (remove) byId('cancel').focus();
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (saving) return;
  const errorBox = byId('form-error');
  errorBox.hidden = true;
  const data = Object.fromEntries(new FormData(form));
  if (!deleting) {
    for (const name of textFields) {
      data[name] = data[name].trim();
      if (!data[name]) {
        const input = form.elements.namedItem(name);
        input.value = '';
        input.reportValidity();
        return;
      }
    }
    data.quantity = Number(data.quantity);
    data.minimum_stock = Number(data.minimum_stock);
  }
  saving = true;
  save.disabled = true;
  byId('cancel').disabled = true;
  for (const input of fields.querySelectorAll('input')) input.disabled = true;
  const label = save.textContent;
  save.textContent = deleting ? 'Menghapus…' : 'Menyimpan…';
  try {
    await request(selected ? `/${selected.id}` : '', {
      method: deleting ? 'DELETE' : selected ? 'PUT' : 'POST',
      ...(deleting ? {} : {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }),
    });
    notice = deleting ? 'Barang dihapus.' : 'Barang disimpan.';
    editor.close();
    await load();
    (byId('retry').hidden ? byId('add') : byId('retry')).focus();
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    save.textContent = label;
    save.disabled = false;
    byId('cancel').disabled = false;
    for (const input of fields.querySelectorAll('input')) input.disabled = deleting;
    saving = false;
  }
});

editor.addEventListener('cancel', (event) => {
  if (saving) event.preventDefault();
});
byId('cancel').addEventListener('click', () => editor.close());
byId('add').addEventListener('click', () => openEditor());
byId('retry').addEventListener('click', load);
for (const control of [search, category, stock]) {
  control.addEventListener('input', () => {
    notice = '';
    render();
  });
}
load();
