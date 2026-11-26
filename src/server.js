'use strict';

const { readFileSync } = require('node:fs');
const mysql = require('mysql2/promise');
const { createApp } = require('./app');

function port(value) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error('Port tidak valid.');
  }
  return parsed;
}

async function start() {
  const {
    HOST = '127.0.0.1', PORT = '8080',
    DB_HOST = '127.0.0.1', DB_PORT = '3306', DB_NAME = 'bike_inventory',
    DB_USER, DB_PASSWORD, DB_SSL_CA,
  } = process.env;

  if (!DB_USER || !DB_PASSWORD) throw new Error('Isi DB_USER dan DB_PASSWORD pada .env.');

  const appPort = port(PORT);
  const pool = mysql.createPool({
    host: DB_HOST,
    port: port(DB_PORT),
    database: DB_NAME,
    user: DB_USER,
    password: DB_PASSWORD,
    charset: 'utf8mb4',
    connectionLimit: 5,
    flags: ['FOUND_ROWS'],
    ...(DB_SSL_CA ? {
      ssl: { ca: readFileSync(DB_SSL_CA, 'utf8'), rejectUnauthorized: true, verifyIdentity: true },
    } : {}),
  });

  try {
    await pool.query('SELECT 1 FROM items LIMIT 1');
    const server = createApp(pool).listen(appPort, HOST);
    server.on('listening', () => console.log(`Inventory API listening on http://${HOST}:${appPort}`));
    server.on('error', async (error) => {
      console.error('HTTP server failed:', error.code ?? error.name);
      process.exitCode = 1;
      await pool.end();
    });
    function stop() {
      server.close(() => void pool.end());
    }
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  } catch (error) {
    await pool.end();
    throw error;
  }
}

start().catch((error) => {
  console.error('Startup failed:', error.code ?? error.message);
  process.exitCode = 1;
});
