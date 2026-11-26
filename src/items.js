'use strict';

const maximumUnsignedInt = 4_294_967_295;
const columns = 'id, name, category, specification, quantity, minimum_stock, rack_location';

class ValidationError extends Error {}

function requiredText(value, field, limit) {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  if (!cleaned || Array.from(cleaned).length > limit) {
    throw new ValidationError(`${field} wajib berupa teks dengan panjang 1–${limit} karakter.`);
  }
  return cleaned;
}

function stockNumber(value, field) {
  if (!Number.isInteger(value) || value < 0 || value > maximumUnsignedInt) {
    throw new ValidationError(`${field} harus berupa bilangan bulat antara 0 dan ${maximumUnsignedInt}.`);
  }
  return value;
}

function itemId(value) {
  const id = Number(value);
  if (!/^[1-9]\d{0,9}$/.test(value) || id > maximumUnsignedInt) {
    throw new ValidationError('ID barang harus berupa bilangan bulat positif yang valid.');
  }
  return id;
}

function validateItem(data) {
  const item = data ?? {};
  return {
    name: requiredText(item.name, 'name', 100),
    category: requiredText(item.category, 'category', 80),
    specification: requiredText(item.specification, 'specification', 120),
    quantity: stockNumber(item.quantity, 'quantity'),
    minimum_stock: stockNumber(item.minimum_stock, 'minimum_stock'),
    rack_location: requiredText(item.rack_location, 'rack_location', 60),
  };
}

function withStockStatus(item) {
  return {
    ...item,
    stock_status: item.quantity <= item.minimum_stock ? 'needs_restock' : 'in_stock',
  };
}

function createItemsRepository(pool) {
  return {
    async list(search) {
      const filters = search
        ? 'WHERE LOCATE(?, name) > 0 OR LOCATE(?, specification) > 0 OR LOCATE(?, category) > 0'
        : '';
      const values = search ? [search, search, search] : [];
      const [rows] = await pool.execute(
        `SELECT ${columns} FROM items ${filters} ORDER BY name, specification, id`,
        values,
      );
      return rows.map(withStockStatus);
    },

    async create(item) {
      const [result] = await pool.execute(
        `INSERT INTO items (name, category, specification, quantity, minimum_stock, rack_location)
         VALUES (?, ?, ?, ?, ?, ?)`,
        Object.values(item),
      );
      return withStockStatus({ id: result.insertId, ...item });
    },

    async update(id, item) {
      const [result] = await pool.execute(
        `UPDATE items SET name = ?, category = ?, specification = ?, quantity = ?,
                          minimum_stock = ?, rack_location = ?
         WHERE id = ?`,
        [...Object.values(item), id],
      );
      return result.affectedRows ? withStockStatus({ id, ...item }) : null;
    },

    async remove(id) {
      const [result] = await pool.execute('DELETE FROM items WHERE id = ?', [id]);
      return result.affectedRows > 0;
    },
  };
}

module.exports = { createItemsRepository, itemId, requiredText, validateItem, ValidationError };
