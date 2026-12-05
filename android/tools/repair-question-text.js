'use strict';

// Reviewed, field-scoped repairs for the already-corrupt Windows v1.0 bank.
// Keep this at the import boundary: renderers must never guess missing words.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const repairs = require('./question-text-repairs.json');

function applyQuestionTextRepairs(questions) {
  const byId = new Map(questions.map(q => [q.i, q]));
  if (byId.size !== questions.length) throw new Error('Duplicate question IDs');
  // Validate the entire patch BEFORE mutating anything.
  for (const r of repairs) {
    const q = byId.get(r.id);
    if (!q) throw new Error('Missing repair target: ' + r.id);
    if (r.field !== 's' && r.field !== 'o') throw new Error('Invalid repair field');
    const actual = r.field === 's' ? q.s : q.o[r.index] && q.o[r.index][0];
    // A later source-verified repair can supersede an earlier reviewed value.
    // Accept only explicitly recorded intermediate releases, never arbitrary text.
    if (actual !== r.before && actual !== r.after && !(r.previous || []).includes(actual)) throw new Error('Source changed; review repair: ' + r.id + '/' + r.field + '/' + r.index);
  }
  for (const r of repairs) {
    const q = byId.get(r.id);
    if (r.field === 's') q.s = r.after;
    else q.o[r.index][0] = r.after;
  }
  return questions;
}

if (require.main === module) {
  const file = path.resolve(__dirname, '../app/assets/data/questions.js');
  const source = fs.readFileSync(file, 'utf8');
  const context = { window: {} };
  vm.runInNewContext(source, context);
  const questions = context.window.YQ_QUESTIONS;
  applyQuestionTextRepairs(questions);
  // Preserve the bundle wrapper, including its exact global variable name.
  const match = /window\.YQ_QUESTIONS\s*=\s*(\[[\s\S]*\]);/.exec(source);
  if (!match) throw new Error('Unrecognized questions bundle format');
  const output = source.slice(0, match.index) + match[0].replace(match[1], () => JSON.stringify(questions)) + source.slice(match.index + match[0].length);
  if (process.argv.includes('--write')) fs.writeFileSync(file, output, 'utf8');
  else console.log('Validated ' + repairs.length + ' field repairs. Use --write to update the bundle.');
}

module.exports = { applyQuestionTextRepairs };
