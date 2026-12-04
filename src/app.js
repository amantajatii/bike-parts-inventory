'use strict';

const { join } = require('node:path');
const express = require('express');
const { createItemsRepository, itemId, requiredText, validateItem, ValidationError } = require('./items');

function createApp(pool) {
  const app = express();
  const items = createItemsRepository(pool);
  app.disable('x-powered-by');
  app.use(express.static(join(__dirname, '../public')));
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/items', async (req, res) => {
    const search = req.query.q === undefined ? '' : requiredText(req.query.q, 'q', 120);
    res.json(await items.list(search));
  });

  app.post('/api/items', async (req, res) => {
    res.status(201).json(await items.create(validateItem(req.body)));
  });

  app.put('/api/items/:id', async (req, res) => {
    const item = await items.update(itemId(req.params.id), validateItem(req.body));
    if (!item) {
      return res.status(404).json({ error: 'Barang tidak ditemukan.' });
    }
    res.json(item);
  });

  app.delete('/api/items/:id', async (req, res) => {
    if (!await items.remove(itemId(req.params.id))) {
      return res.status(404).json({ error: 'Barang tidak ditemukan.' });
    }
    res.status(204).end();
  });

  app.use((_req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }));

  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof ValidationError) {
      return res.status(400).json({ error: error.message });
    }
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Payload JSON tidak valid.' });
    }
    if (error.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Payload melebihi 16 KB.' });
    }
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Barang dengan nama dan spesifikasi tersebut sudah ada.' });
    }
    if (Number.isInteger(error.status) && error.status >= 400 && error.status < 500) {
      return res.status(error.status).json({ error: 'Request tidak dapat diproses.' });
    }
    console.error('Request failed:', error.code ?? error.name);
    res.status(500).json({ error: 'Terjadi kesalahan saat memproses data inventaris.' });
  });

  return app;
}

module.exports = { createApp };
