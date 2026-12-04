// Le CRM historique (crm/index.html) embarque les documents de packages/shared (paquet AmaneDocs, injecté par
// scripts/crm-docs.mjs) : ce test échoue tant que le bloc injecté ne correspond pas aux sources actuelles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { check, readBlock, sourceFiles, COMMAND, CRM } from '../../../scripts/crm-docs.mjs';
import { devisTotals, EXEMPLE_DEVIS } from '../index.js';

test(`crm/index.html : paquet AmaneDocs à jour (sinon : ${COMMAND})`, () => {
  const problems = check(fs.readFileSync(CRM, 'utf8'));
  assert.deepEqual(problems, [], `Le paquet AmaneDocs injecté dans crm/index.html n'est pas à jour (${problems.join(' ; ')}). Lancez : ${COMMAND}`);
});

test('AmaneDocs : sources suivies et paquet exécutable hors navigateur', () => {
  const files = sourceFiles().map((f) => f.split(/[\\/]/).pop());
  for (const f of ['docs.js', 'rules.js', 'i18n.js', 'constants.js', 'tokens.js', 'devis-edit.js', 'exemples.js']) assert.ok(files.includes(f), f + ' suivi');
  const b = readBlock();
  const ctx = {}; vm.createContext(ctx); vm.runInContext(b.code, ctx);
  const A = ctx.AmaneDocs;
  assert.equal(typeof A.devisDoc, 'function');
  assert.equal(A.devisTotals(A.EXEMPLE_DEVIS).ttc, devisTotals(EXEMPLE_DEVIS).ttc);
  assert.equal(A.devisTotals(A.EXEMPLE_DEVIS).ttc, 16500);
  const html = A.devisDoc({ mission: { titre: 'X', devis: A.EXEMPLE_DEVIS }, client: {}, placeholders: true });
  assert.ok(html.includes('Cadrage &amp; conception') || html.includes('Cadrage <em class="amp">&amp;</em> conception'));
  assert.ok(!/<\/script/i.test(b.code), 'aucun « </script » littéral dans le bloc injecté');
});
