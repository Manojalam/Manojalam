import assert from 'node:assert/strict';
import test from 'node:test';
import { siddhantaKaumudiOpening } from './siddhanta-kaumudi-opening.mjs';

test('keeps the verified Kaumudī openings, rather than Kāśikā or later examples', () => {
  for (const [source, expected] of [
    ['क्रियावाचिनो भ्वादयो धातुसंज्ञाः स्युः ॥', 'क्रियावाचिनो भ्वादयो धातुसंज्ञाः स्युः ॥'],
    ['हल् (माहेश्वरसूत्रम् 14) इति सूत्रेऽन्त्यमित्स्यात् ॥', 'हल् (माहेश्वरसूत्रम् 14) इति सूत्रेऽन्त्यमित्स्यात् ॥'],
    ['अनुदात्तेत उपदेशे यो ङित्तदन्ताच्च धातोर्लस्य स्थाने आत्मनेपदं स्यात् ॥', 'अनुदात्तेत उपदेशे यो ङित्तदन्ताच्च धातोर्लस्य स्थाने आत्मनेपदं स्यात् ॥'],
    ['ङितो लस्य परस्मैपदमिकारान्तं यत्तस्य लोपः स्यात् । अभवत् । अभवताम् । अभवन् ॥', 'ङितो लस्य परस्मैपदमिकारान्तं यत्तस्य लोपः स्यात् ।'],
  ]) assert.equal(siddhantaKaumudiOpening(source), expected);
});

test('uses only the first explicit line or sentence and normalizes display whitespace', () => {
  assert.equal(siddhantaKaumudiOpening('<p>आदेशः\tस्थानिवत्स्यात्<br>द्वितीयः भागः ।</p>'), 'आदेशः स्थानिवत्स्यात्');
  assert.equal(siddhantaKaumudiOpening('आदेशः स्यात्\\nअपरः भागः ।'), 'आदेशः स्यात्');
  assert.equal(siddhantaKaumudiOpening('लेडुत्तमसकारस्य वा लोपः स्यात् । करवाव । करवावः ।'), 'लेडुत्तमसकारस्य वा लोपः स्यात् ।');
});

test('removes references and display markup without losing quoted Sanskrit or varttika text', () => {
  assert.equal(siddhantaKaumudiOpening('<<कडाराः कर्मधारये>> <{SK751}> इत्यतः प्राक् [[समास]] इत्यधिक्रियते । अपरः भागः ।'),
    'कडाराः कर्मधारये इत्यतः प्राक् समास इत्यधिक्रियते ।');
  assert.equal(siddhantaKaumudiOpening('।<!परस्परोपपदाच्चेति वक्तव्यम् !> (वार्तिकम्) ॥ इतरेतरस्यान्योन्यस्य परस्परस्य वा व्यतिलुनन्ति ॥'),
    'परस्परोपपदाच्चेति वक्तव्यम् (वार्तिकम्) ॥');
  assert.equal(siddhantaKaumudiOpening('<strong>आदेशः</strong>&nbsp;स्यात् ।'), 'आदेशः स्यात् ।');
});

test('skips explicitly marked introductory dhātu lines, preserving the commentary opening', () => {
  assert.equal(siddhantaKaumudiOpening('{$ {!1011 अद!} भक्षणे$} । द्वौ परस्मैपदिनौ ॥\nलुक्स्यात् । अत्ति । अत्तः । अदन्ति ॥'), 'लुक्स्यात् ।');
  assert.equal(siddhantaKaumudiOpening('{$ {!1083 हु!} दानादनयोः $}। आदाने चेत्येके । इतश्चत्वारः परस्मैपदिनः ॥\nशपः श्लुः स्यात् ॥'), 'शपः श्लुः स्यात् ॥');
  assert.equal(siddhantaKaumudiOpening('{$ {!1534 चुर!} स्तेये$} ॥\nएभ्यो णिच् स्यात् । चूर्णान्तेभ्यः ।'), 'एभ्यो णिच् स्यात् ।');
});

test('does not invent fuller explanations or use full undelimited entries', () => {
  assert.equal(siddhantaKaumudiOpening('बभूवे । अनुबभूवे ॥'), 'बभूवे ।');
  assert.equal(siddhantaKaumudiOpening('स्पष्टम् । अलोऽन्त्यसूत्रापवादः ।'), 'स्पष्टम् ।');
  for (const source of [undefined, null, {}, '', '   ', '। ॥', '<{SK1}> ॥', 'Undelimited commentary']) {
    assert.equal(siddhantaKaumudiOpening(source), '');
  }
});
