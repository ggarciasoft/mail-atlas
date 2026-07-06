#!/usr/bin/env node

import Database from 'better-sqlite3';

const db = new Database('./data/offers.sqlite');
const count = db.prepare('SELECT COUNT(*) as count FROM offers').get();
const offers = db.prepare('SELECT id, source_email_id, merchant, confidence, validation_status FROM offers').all();

console.log('Total offers in DB:', count.count);
offers.forEach(o => {
  console.log(`  ID ${o.id}: Email ${o.source_email_id} - ${o.merchant} (confidence: ${o.confidence}, status: ${o.validation_status})`);
});

db.close();
