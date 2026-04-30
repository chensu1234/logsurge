/**
 * patterns.js — Pattern file loader and builder for LogSurge
 * Supports YAML pattern definition files with regex, severity, and action fields.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('yaml');

const VALID_SEVERITIES = ['critical', 'error', 'warning', 'info', 'debug'];
const VALID_ACTIONS    = ['log', 'alert', 'console', 'file', 'command', 'exec', 'webhook'];

/**
 * Load and compile patterns from a YAML file.
 * @param {string} patternsPath
 * @returns {Array<Object>} compiled patterns with .regex (RegExp), .name, .severity, .action
 */
function buildPatterns(patternsPath) {
  if (!patternsPath || !fs.existsSync(patternsPath)) {
    return [];
  }

  const raw = fs.readFileSync(patternsPath, 'utf8');
  const doc = yaml.parse(raw);

  if (!doc) return [];

  // Support both list form and { patterns: [...] } wrapper
  const rawPatterns = Array.isArray(doc) ? doc : (doc.patterns || []);

  const compiled = [];
  for (const entry of rawPatterns) {
    const pattern = _compileEntry(entry);
    if (pattern) compiled.push(pattern);
  }

  return compiled;
}

/**
 * Compile a single pattern entry to a normalized object with a RegExp.
 * @param {Object} entry
 * @returns {Object|null}
 */
function _compileEntry(entry) {
  if (!entry) return null;

  const name = String(entry.name || entry.label || 'unnamed').trim();
  const regexStr = entry.regex || entry.pattern || entry.match;

  if (!regexStr) {
    console.warn(`[logsurge] Pattern "${name}" has no regex field — skipping.`);
    return null;
  }

  let regex;
  try {
    // Support both plain strings and /flags-suffix form
    regex = _parseRegex(regexStr);
  } catch (err) {
    console.warn(`[logsurge] Pattern "${name}" has invalid regex "${regexStr}": ${err.message}`);
    return null;
  }

  const severity = VALID_SEVERITIES.includes(entry.severity)
    ? entry.severity
    : 'info';

  const action = VALID_ACTIONS.includes(entry.action)
    ? entry.action
    : 'log';

  return {
    name,
    regex,
    severity,
    action,
    command: entry.command || entry.exec || entry.webhook || null,
    alertFile: entry.alertFile || null,
    description: entry.description || null,
  };
}

/**
 * Parse a regex from a string that may include /flags.
 * e.g. "error\\b", "/error\\b/i", "/error\\b/gi"
 * @param {string} str
 * @returns {RegExp}
 */
function _parseRegex(str) {
  const trimmed = str.trim();
  const m = trimmed.match(/^\/(.+?)\/([gimsuy]*)$/);
  if (m) {
    return new RegExp(m[1], m[2]);
  }
  return new RegExp(trimmed);
}

/**
 * Build a default patterns file at the given path.
 * @param {string} destPath
 */
function createDefaultPatterns(destPath) {
  const defaults = `# LogSurge default patterns
# https://github.com/yourusername/logsurge

patterns:
  - name: Critical Error
    regex: '\\b(FATAL|CRITICAL|critical)\\b'
    severity: critical
    action: console

  - name: Error
    regex: '\\b(error|Error|ERROR)\\b'
    severity: error
    action: log

  - name: Warning
    regex: '\\b(warning|Warning|WARN)\\b'
    severity: warning
    action: log

  - name: Exception
    regex: '\\bexception|Exception|EXCEPTION\\b'
    severity: error
    action: console

  - name: Failed
    regex: '\\bfailed|Failed|FAILED\\b'
    severity: error
    action: log

  - name: Rate Limited
    regex: '\\b(rate.limit|ratelimit|429|too.many.requests)\\b'
    severity: warning
    action: log

  - name: Auth Failure
    regex: '\\b(auth.*fail|unauthorized|403|invalid.token)\\b'
    severity: warning
    action: log

  - name: Timeout
    regex: '\\b(timeout|TimedOut|timed.out)\\b'
    severity: warning
    action: log

  - name: Success
    regex: '\\b(success|SUCCESS|completed|200|201|204)\\b'
    severity: info
    action: log
`;

  try {
    const dir = path.dirname(destPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(destPath, defaults, 'utf8');
  } catch (err) {
    // Silently fail
  }
}

module.exports = { buildPatterns, createDefaultPatterns };
