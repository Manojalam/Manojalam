import test from 'node:test';
import assert from 'node:assert/strict';
import { kashikaOpening } from './kashika-opening.mjs';
test('keeps only the first Sanskrit sentence', () => {
  assert.equal(kashikaOpening('अर्थः भवति। उदाहरणम्। अधिकम्॥'), 'अर्थः भवति।');
  assert.equal(kashikaOpening('अर्थः भवति॥ अधिकम्'), 'अर्थः भवति॥');
});
test('cleans source markup without splitting numbered references', () => {
  assert.equal(kashikaOpening('<<सूत्रम्>> [[१.२.१३]] अर्थः। उदाहरणम्।'), 'सूत्रम् १.२.१३ अर्थः।');
  assert.equal(kashikaOpening('  <p>अर्थः<br>अधिकम्।</p>'), 'अर्थः');
  assert.equal(kashikaOpening('अर्थः\\nअधिकम्।'), 'अर्थः');
});
test('does not substitute a full undelimited commentary', () => {
  assert.equal(kashikaOpening(''), '');
  assert.equal(kashikaOpening(null), '');
  assert.equal(kashikaOpening('undelimited commentary'), '');
});
