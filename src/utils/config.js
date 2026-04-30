/**
 * config.js — YAML config file loader for LogSurge
 */
'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('yaml');

/**
 * Load and validate a YAML config file.
 * @param {string} configPath
 * @returns {Object}
 */
function loadConfig(configPath) {
  const raw = fs.readFileSync(configPath, 'utf8');
  const doc = yaml.parse(raw);

  if (!doc) return {};

  // Normalize to flat config object
  const cfg = {};

  // Watch targets
  if (doc.watch) {
    if (Array.isArray(doc.watch)) {
      // Multi-watch config: use first entry's file
      cfg.file = doc.watch[0].file || doc.watch[0].path || null;
      cfg.patterns = doc.watch[0].patterns || null;
    } else if (typeof doc.watch === 'object') {
      cfg.file = doc.watch.file || doc.watch.path || null;
      cfg.patterns = doc.watch.patterns || null;
    }
  }

  // Direct file/path
  if (doc.file) cfg.file = doc.file;
  if (doc.path) cfg.path = doc.path;

  // General options
  if (doc.output) cfg.output = doc.output;
  if (doc.mode) cfg.mode = doc.mode;
  if (typeof doc.lines === 'number') cfg.lines = doc.lines;
  if (typeof doc.interval === 'number') cfg.interval = doc.interval;
  if (typeof doc.colors === 'boolean') cfg.colors = doc.colors;
  if (typeof doc.quiet === 'boolean') cfg.quiet = doc.quiet;
  if (typeof doc.verbose === 'boolean') cfg.verbose = doc.verbose;

  // Patterns file (top-level)
  if (doc.patterns && typeof doc.patterns === 'string') {
    cfg.patterns = doc.patterns;
  }

  return cfg;
}

module.exports = { loadConfig };
