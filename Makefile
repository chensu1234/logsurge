.PHONY: install build test lint clean start watch help

NAME=logsurge
BIN=bin/$(NAME)
DIST=dist/$(NAME)

# ─── Install dependencies ─────────────────────────────────────────────────────
install:
	@echo "Installing dependencies..."
	npm install
	@echo "Run 'make build' to build the binary wrapper, or 'make start' to run directly."

# ─── Build the CLI entry point (makes bin/logsurge executable) ───────────────
build:
	@echo "Building $(NAME)..."
	chmod +x bin/$(NAME).js
	@# Symlink for global use
	@mkdir -p /usr/local/bin 2>/dev/null || true
	@ln -sf "$(shell pwd)/bin/$(NAME).js" /usr/local/bin/$(NAME) 2>/dev/null && echo "Installed to /usr/local/bin/$(NAME)" || true
	@echo "Done. Run: logsurge --help"

# ─── Install globally (npm link) ──────────────────────────────────────────────
link:
	npm link

# ─── Run directly with Node.js ───────────────────────────────────────────────
start:
	node ./bin/$(NAME).js

# ─── Run with a sample log ───────────────────────────────────────────────────
watch:
	node ./bin/$(NAME).js -f ./test/sample.log --verbose

# ─── Test ────────────────────────────────────────────────────────────────────
test:
	node --test ./test/

# ─── Lint ────────────────────────────────────────────────────────────────────
lint:
	npx eslint src/ || true

# ─── Clean ──────────────────────────────────────────────────────────────────
clean:
	rm -f $(BIN)
	rm -rf node_modules
	rm -f /usr/local/bin/$(NAME)

# ─── Generate sample log for testing ─────────────────────────────────────────
sample:
	@echo "Generating sample log..."
	@mkdir -p test
	@node -e "
const fs = require('fs');
const lines = [];
const levels = ['INFO', 'WARN', 'ERROR', 'DEBUG', 'FATAL'];
const msgs = ['Request received', 'Processing data', 'Query executed', 'Cache miss', 'Auth successful', 'Rate limited', 'Timeout waiting for response', 'Connection refused', 'File not found', 'User logged in'];
const now = new Date();
for (let i = 0; i < 500; i++) {
  const t = new Date(now - i * 1000);
  const level = levels[Math.floor(Math.random() * levels.length)];
  const msg = msgs[Math.floor(Math.random() * msgs.length)];
  lines.push(\`\${t.toISOString()} [\${level}] \${msg} [req-\${i}]\`);
}
fs.writeFileSync('test/sample.log', lines.join('\n') + '\n');
console.log('Created test/sample.log with 500 lines');
"

# ─── Help ────────────────────────────────────────────────────────────────────
help:
	@echo "LogSurge Makefile targets:"
	@echo "  make install  - Install npm dependencies"
	@echo "  make build    - Build CLI wrapper and symlink to /usr/local/bin"
	@echo "  make link     - npm link for global installation"
	@echo "  make start    - Run logsurge directly with Node.js"
	@echo "  make watch    - Run logsurge on the sample log file"
	@echo "  make test     - Run unit tests"
	@echo "  make lint     - Run ESLint"
	@echo "  make sample   - Generate a sample log file for testing"
	@echo "  make clean    - Remove build artifacts and node_modules"
