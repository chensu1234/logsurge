/**
 * logsurge unit tests
 */
'use strict';

const { describe, it, beforeEach, after } = require('node:test');
const assert = require('node:assert');

const { StatsTracker } = require('../src/lib/stats.js');
const { buildPatterns } = require('../src/utils/patterns.js');
const { OutputManager } = require('../src/lib/output.js');

// ─── StatsTracker ─────────────────────────────────────────────────────────────
describe('StatsTracker', () => {
  let tracker;

  beforeEach(() => {
    tracker = new StatsTracker();
  });

  it('starts at zero', () => {
    const s = tracker.summary();
    assert.strictEqual(s.total, 0);
    assert.strictEqual(s.errors, 0);
    assert.strictEqual(s.warnings, 0);
  });

  it('counts total lines', () => {
    tracker.record('hello', { matched: false, fired: [], severity: null });
    tracker.record('world', { matched: false, fired: [], severity: null });
    const s = tracker.summary();
    assert.strictEqual(s.total, 2);
  });

  it('counts errors by severity', () => {
    tracker.record('error 1', { matched: true, fired: [], severity: 'error' });
    tracker.record('error 2', { matched: true, fired: [], severity: 'error' });
    tracker.record('ok', { matched: false, fired: [], severity: null });
    const s = tracker.summary();
    assert.strictEqual(s.errors, 2);
    assert.strictEqual(s.total, 3);
  });

  it('counts warnings', () => {
    tracker.record('warn 1', { matched: true, fired: [], severity: 'warning' });
    const s = tracker.summary();
    assert.strictEqual(s.warnings, 1);
  });

  it('tracks pattern fire counts', () => {
    const pattern = { name: 'Error', regex: /error/, severity: 'error' };
    tracker.record('error foo', { matched: true, fired: [pattern], severity: 'error' });
    tracker.record('error bar', { matched: true, fired: [pattern], severity: 'error' });
    const s = tracker.summary();
    assert.strictEqual(s.patternFires['Error'], 2);
  });

  it('resets all counters', () => {
    tracker.record('error', { matched: true, fired: [], severity: 'error' });
    tracker.reset();
    const s = tracker.summary();
    assert.strictEqual(s.total, 0);
    assert.strictEqual(s.errors, 0);
  });
});

// ─── buildPatterns ─────────────────────────────────────────────────────────────
describe('buildPatterns', () => {
  it('returns empty array for null/undefined', () => {
    assert.deepStrictEqual(buildPatterns(null), []);
    assert.deepStrictEqual(buildPatterns(undefined), []);
  });

  it('returns empty array for non-existent file', () => {
    assert.deepStrictEqual(buildPatterns('/nonexistent/path.yaml'), []);
  });

  it('compiles regex patterns correctly', () => {
    const patterns = buildPatterns('./test/fixtures/patterns.yaml');
    assert.ok(patterns.length > 0);

    const errorPat = patterns.find((p) => p.name === 'Error');
    assert.ok(errorPat);
    assert.ok(errorPat.regex instanceof RegExp);
    assert.ok(errorPat.regex.test('this is an error'));
  });

  it('normalizes severity to info for invalid values', () => {
    const patterns = buildPatterns('./test/fixtures/patterns.yaml');
    const pat = patterns.find((p) => p.name === 'UnknownSeverity');
    if (pat) {
      assert.strictEqual(pat.severity, 'info');
    }
  });

  it('normalizes action to log for invalid values', () => {
    const patterns = buildPatterns('./test/fixtures/patterns.yaml');
    const pat = patterns.find((p) => p.name === 'UnknownAction');
    if (pat) {
      assert.strictEqual(pat.action, 'log');
    }
  });
});

// ─── OutputManager ─────────────────────────────────────────────────────────────
describe('OutputManager', () => {
  it('instantiates without error', () => {
    const out = new OutputManager({ mode: 'terminal', colors: false });
    assert.ok(out);
  });

  it('renders a plain line in terminal mode without throwing', () => {
    const out = new OutputManager({ mode: 'terminal', colors: false });
    out.render('hello world', { matched: false, fired: [], severity: null });
    // If we get here without throwing, the test passes
  });

  it('renders a matched line in terminal mode without throwing', () => {
    const out = new OutputManager({ mode: 'terminal', colors: false });
    const pattern = { name: 'Error', regex: /error/, severity: 'error' };
    out.render('this is an error', { matched: true, fired: [pattern], severity: 'error' });
  });

  it('renders JSON output', () => {
    const out = new OutputManager({ mode: 'json', colors: false });
    // Capture console.log
    let captured;
    const orig = console.log;
    console.log = (v) => { captured = v; };
    out.render('hello', { matched: false, fired: [], severity: null }, { timestamp: '2026-01-01T00:00:00.000Z' });
    console.log = orig;

    const obj = JSON.parse(captured);
    assert.strictEqual(obj.line, 'hello');
    assert.strictEqual(obj.matched, false);
  });

  it('prints CSV header on first matched line', () => {
    const out = new OutputManager({ mode: 'csv', colors: false });
    let lines = [];
    const orig = console.log;
    console.log = (v) => { lines.push(v); };
    const pattern = { name: 'Error', regex: /error/, severity: 'error' };
    out.render('error occurred', { matched: true, fired: [pattern], severity: 'error' });
    console.log = orig;

    assert.ok(lines.length > 0);
    assert.ok(lines[0].startsWith('timestamp,severity,pattern,line'));
  });
});
