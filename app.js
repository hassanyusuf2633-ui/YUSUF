/**
 * SMART CALCULATOR - UI Controller, State, History, Themes & Keyboard Support
 */
(function () {
  'use strict';

  var Engine = window.SmartCalculatorEngine;
  if (!Engine) {
    console.error('SmartCalculatorEngine failed to load.');
    return;
  }

  var STORAGE_KEYS = {
    THEME: 'smart_calc_theme_v1',
    HISTORY: 'smart_calc_history_v1',
    SCI_MODE: 'smart_calc_sci_v1',
    ANGLE_MODE: 'smart_calc_angle_v1'
  };

  var MAX_HISTORY = 40;
  var BINARY_OPS = ['+', '-', '×', '÷', '^'];
  var FUNC_TOKENS = ['sin(', 'cos(', 'tan(', '√('];

  var state = {
    expression: '',
    lastRawResult: '0',
    justEvaluated: false,
    hasError: false,
    scientificMode: false,
    angleMode: 'DEG',
    historyOpen: false,
    theme: 'dark',
    history: []
  };

  // DOM Elements
  var appShell = document.querySelector('.app-shell');
  var expressionDisplay = document.getElementById('expressionDisplay');
  var resultDisplay = document.getElementById('resultDisplay');
  var scientificToggle = document.getElementById('scientificToggle');
  var scientificPanel = document.getElementById('scientificPanel');
  var sciIndicator = document.getElementById('sciIndicator');
  var angleToggle = document.getElementById('angleToggle');
  var themeToggle = document.getElementById('themeToggle');
  var historyToggle = document.getElementById('historyToggle');
  var historyPanel = document.getElementById('historyPanel');
  var historyBackdrop = document.getElementById('historyBackdrop');
  var closeHistoryBtn = document.getElementById('closeHistoryBtn');
  var clearHistoryBtn = document.getElementById('clearHistoryBtn');
  var historyList = document.getElementById('historyList');
  var historyBadge = document.getElementById('historyBadge');
  var historyCountLabel = document.getElementById('historyCountLabel');
  var copyResultBtn = document.getElementById('copyResultBtn');
  var allCalcButtons = document.querySelectorAll('.calc-btn');

  /* ------------------------------------------------------------------------
     Storage Helpers
     ------------------------------------------------------------------------ */

  function safeGetStorage(key, fallback) {
    try {
      var val = localStorage.getItem(key);
      return val !== null ? val : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function safeSetStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      // Ignore storage quota / privacy mode errors
    }
  }

  function loadPreferences() {
    var savedTheme = safeGetStorage(STORAGE_KEYS.THEME, 'dark');
    applyTheme(savedTheme === 'light' ? 'light' : 'dark', false);

    var savedSci = safeGetStorage(STORAGE_KEYS.SCI_MODE, 'false');
    setScientificMode(savedSci === 'true', false);

    var savedAngle = safeGetStorage(STORAGE_KEYS.ANGLE_MODE, 'DEG');
    setAngleMode(savedAngle === 'RAD' ? 'RAD' : 'DEG', false);

    try {
      var rawHist = safeGetStorage(STORAGE_KEYS.HISTORY, '[]');
      var parsed = JSON.parse(rawHist);
      if (Array.isArray(parsed)) {
        state.history = parsed.slice(0, MAX_HISTORY);
      }
    } catch (e) {
      state.history = [];
    }
    renderHistory();
  }

  /* ------------------------------------------------------------------------
     Theme, Scientific Mode & Angle Mode
     ------------------------------------------------------------------------ */

  function applyTheme(theme, persist) {
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    themeToggle.setAttribute(
      'aria-label',
      theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'
    );
    if (persist !== false) {
      safeSetStorage(STORAGE_KEYS.THEME, theme);
    }
  }

  function setScientificMode(enabled, persist) {
    state.scientificMode = Boolean(enabled);
    scientificPanel.classList.toggle('open', state.scientificMode);
    scientificPanel.setAttribute('aria-hidden', String(!state.scientificMode));
    scientificToggle.setAttribute('aria-pressed', String(state.scientificMode));
    sciIndicator.classList.toggle('hidden', !state.scientificMode);
    if (persist !== false) {
      safeSetStorage(STORAGE_KEYS.SCI_MODE, String(state.scientificMode));
    }
  }

  function setAngleMode(mode, persist) {
    state.angleMode = mode === 'RAD' ? 'RAD' : 'DEG';
    angleToggle.textContent = state.angleMode;
    if (persist !== false) {
      safeSetStorage(STORAGE_KEYS.ANGLE_MODE, state.angleMode);
    }
    updateDisplay();
  }

  function setHistoryOpen(open) {
    state.historyOpen = Boolean(open);
    appShell.classList.toggle('history-open', state.historyOpen);
    historyPanel.setAttribute('aria-hidden', String(!state.historyOpen));
    historyToggle.setAttribute('aria-expanded', String(state.historyOpen));
    historyBackdrop.classList.toggle('visible', state.historyOpen);
  }

  /* ------------------------------------------------------------------------
     Expression Formatting & Display Updates
     ------------------------------------------------------------------------ */

  function formatExpressionForDisplay(expr) {
    if (!expr) return '';
    return expr
      .replace(/([+\-×÷^])/g, ' $1 ')
      .replace(/\(\s-\s/g, '(-')
      .replace(/^\s-\s/, '-')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function rawNumberToString(num) {
    if (!Number.isFinite(num)) return '0';
    var cleaned = Engine.normalizeNumber(num);
    return Object.is(cleaned, -0) ? '0' : String(cleaned);
  }

  function getTrailingNumberToken(expr) {
    var match = expr.match(/(\d*\.?\d+)$/);
    return match ? match[1] : null;
  }

  function endsWithBinaryOp(expr) {
    if (!expr) return false;
    var last = expr.charAt(expr.length - 1);
    return BINARY_OPS.indexOf(last) !== -1;
  }

  function endsWithValue(expr) {
    if (!expr) return false;
    var last = expr.charAt(expr.length - 1);
    return (
      (last >= '0' && last <= '9') ||
      last === '.' ||
      last === ')' ||
      last === '%' ||
      last === '²' ||
      last === 'π' ||
      last === 'e'
    );
  }

  function shouldShowLivePreview(expr) {
    if (!expr) return false;
    // Show live preview when expression contains an operator, function, or constant
    return /[+\-×÷^%²()πe]|sin|cos|tan|√/.test(expr);
  }

  function triggerResultPop() {
    resultDisplay.classList.remove('pop');
    // Force reflow to restart animation
    void resultDisplay.offsetWidth;
    resultDisplay.classList.add('pop');
  }

  function updateDisplay(finalMode) {
    if (state.hasError) {
      return;
    }

    if (!state.expression) {
      expressionDisplay.textContent = '';
      resultDisplay.textContent = '0';
      resultDisplay.setAttribute('data-state', 'idle');
      return;
    }

    if (finalMode) {
      expressionDisplay.textContent = formatExpressionForDisplay(state.expression) + ' =';
      resultDisplay.textContent = Engine.formatResult(Number(state.lastRawResult));
      resultDisplay.setAttribute('data-state', 'final');
      triggerResultPop();
    } else {
      expressionDisplay.textContent = formatExpressionForDisplay(state.expression);

      if (shouldShowLivePreview(state.expression)) {
        try {
          var previewVal = Engine.evaluate(state.expression, { angleMode: state.angleMode });
          resultDisplay.textContent = Engine.formatResult(previewVal);
          resultDisplay.setAttribute('data-state', 'preview');
        } catch (e) {
          // While typing an incomplete expression like "12 +", keep current display calm
          var trailing = getTrailingNumberToken(state.expression);
          if (trailing) {
            resultDisplay.textContent = trailing;
            resultDisplay.setAttribute('data-state', 'idle');
          }
        }
      } else {
        // Pure number input: format integer part nicely while preserving trailing decimal/zeros
        var parts = state.expression.split('.');
        var intFormatted = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        resultDisplay.textContent = parts.length > 1 ? intFormatted + '.' + parts[1] : intFormatted;
        resultDisplay.setAttribute('data-state', 'idle');
      }
    }

    // Keep rightmost part of expression visible
    expressionDisplay.scrollLeft = expressionDisplay.scrollWidth;
    resultDisplay.scrollLeft = resultDisplay.scrollWidth;
  }

  function showError(message) {
    state.hasError = true;
    state.justEvaluated = false;
    resultDisplay.textContent = message || 'Error';
    resultDisplay.setAttribute('data-state', 'error');
    triggerResultPop();
  }

  /* ------------------------------------------------------------------------
     Calculator Input Actions
     ------------------------------------------------------------------------ */

  function clearAll() {
    state.expression = '';
    state.lastRawResult = '0';
    state.justEvaluated = false;
    state.hasError = false;
    updateDisplay(false);
  }

  function handleDigit(digit) {
    if (state.hasError || state.justEvaluated) {
      state.expression = '';
      state.hasError = false;
      state.justEvaluated = false;
    }

    // Avoid leading redundant zeros like "00" at number start
    var trailing = getTrailingNumberToken(state.expression);
    if (trailing === '0') {
      state.expression = state.expression.slice(0, -1) + digit;
    } else {
      state.expression += digit;
    }
    updateDisplay(false);
  }

  function handleDecimal() {
    if (state.hasError || state.justEvaluated) {
      state.expression = '0.';
      state.hasError = false;
      state.justEvaluated = false;
      updateDisplay(false);
      return;
    }

    var trailing = getTrailingNumberToken(state.expression);
    if (trailing && trailing.indexOf('.') !== -1) {
      return; // Current number already contains a decimal point
    }

    if (!state.expression || !trailing) {
      if (state.expression && !endsWithBinaryOp(state.expression) && state.expression.slice(-1) !== '(') {
        // e.g. after ')' or 'π' or '%', insert implicit 0.
        state.expression += '0.';
      } else {
        state.expression += '0.';
      }
    } else {
      state.expression += '.';
    }
    updateDisplay(false);
  }

  function handleOperator(op) {
    if (state.hasError) {
      state.expression = '0';
      state.hasError = false;
    }

    if (state.justEvaluated) {
      state.expression = state.lastRawResult;
      state.justEvaluated = false;
    }

    if (!state.expression) {
      if (op === '-') {
        state.expression = '-';
      } else {
        state.expression = '0' + op;
      }
      updateDisplay(false);
      return;
    }

    if (state.expression === '-') {
      if (op !== '-') {
        state.expression = '0' + op;
        updateDisplay(false);
      }
      return;
    }

    var lastChar = state.expression.charAt(state.expression.length - 1);
    if (lastChar === '(') {
      if (op === '-') {
        state.expression += '-';
        updateDisplay(false);
      }
      return;
    }

    if (endsWithBinaryOp(state.expression)) {
      // Allow negative exponent or negative divisor like 5×-2? Replace binary op for clarity
      // unless user specifically types '-' after '×', '÷', or '^'.
      if (op === '-' && (lastChar === '×' || lastChar === '÷' || lastChar === '^')) {
        state.expression += '-';
      } else {
        // If already ended with e.g. '×-', replace both
        if (state.expression.length >= 2 && lastChar === '-' && BINARY_OPS.indexOf(state.expression.charAt(state.expression.length - 2)) !== -1) {
          state.expression = state.expression.slice(0, -2) + op;
        } else {
          state.expression = state.expression.slice(0, -1) + op;
        }
      }
    } else {
      state.expression += op;
    }

    updateDisplay(false);
  }

  function handlePercent() {
    if (state.hasError) return;

    if (state.justEvaluated) {
      state.expression = state.lastRawResult;
      state.justEvaluated = false;
    }

    if (!state.expression) return;
    if (endsWithValue(state.expression) && state.expression.slice(-1) !== '%') {
      state.expression += '%';
      updateDisplay(false);
    }
  }

  function handleSquare() {
    if (state.hasError) return;

    if (state.justEvaluated) {
      state.expression = state.lastRawResult;
      state.justEvaluated = false;
    }

    if (!state.expression) {
      state.expression = '0²';
      updateDisplay(false);
      return;
    }

    if (endsWithValue(state.expression)) {
      state.expression += '²';
      updateDisplay(false);
    }
  }

  function handleFunction(funcToken) {
    if (state.hasError || state.justEvaluated) {
      state.expression = '';
      state.hasError = false;
      state.justEvaluated = false;
    }

    state.expression += funcToken;
    updateDisplay(false);
  }

  function handleConstant(constVal) {
    if (state.hasError || state.justEvaluated) {
      state.expression = '';
      state.hasError = false;
      state.justEvaluated = false;
    }

    state.expression += constVal;
    updateDisplay(false);
  }

  function handleParen(paren) {
    if (state.hasError || state.justEvaluated) {
      state.expression = '';
      state.hasError = false;
      state.justEvaluated = false;
    }

    if (paren === ')') {
      var openCount = (state.expression.match(/\(/g) || []).length;
      var closeCount = (state.expression.match(/\)/g) || []).length;
      if (openCount <= closeCount) {
        return;
      }
      if (!state.expression || endsWithBinaryOp(state.expression) || state.expression.slice(-1) === '(') {
        return;
      }
    }

    state.expression += paren;
    updateDisplay(false);
  }

  function handleToggleSign() {
    if (state.hasError) {
      clearAll();
      return;
    }

    if (state.justEvaluated) {
      var num = Number(state.lastRawResult);
      if (Number.isFinite(num) && num !== 0) {
        var negated = rawNumberToString(-num);
        state.expression = negated;
        state.lastRawResult = negated;
      } else {
        state.expression = '-';
      }
      state.justEvaluated = false;
      updateDisplay(false);
      return;
    }

    var expr = state.expression;
    if (!expr) {
      state.expression = '-';
      updateDisplay(false);
      return;
    }
    if (expr === '-') {
      state.expression = '';
      updateDisplay(false);
      return;
    }

    // Case 1: entire expression is a single negative number like "-45.2"
    if (/^-\d*\.?\d+$/.test(expr)) {
      state.expression = expr.slice(1);
      updateDisplay(false);
      return;
    }

    // Case 2: entire expression is a single positive number like "45.2"
    if (/^\d*\.?\d+$/.test(expr)) {
      state.expression = '-' + expr;
      updateDisplay(false);
      return;
    }

    // Case 3: trailing wrapped negative number like "12+(-45)"
    var wrappedMatch = expr.match(/\(-(\d*\.?\d+)\)$/);
    if (wrappedMatch) {
      state.expression = expr.slice(0, wrappedMatch.index) + wrappedMatch[1];
      updateDisplay(false);
      return;
    }

    // Case 4: trailing positive number after operator/paren like "12+45" or "sin(30"
    var trailingNumMatch = expr.match(/(\d*\.?\d+)$/);
    if (trailingNumMatch) {
      var idx = trailingNumMatch.index;
      var before = expr.slice(0, idx);
      // If preceded directly by '(-', unwrap
      if (before.slice(-2) === '(-') {
        state.expression = before.slice(0, -1) + trailingNumMatch[1];
      } else if (before === '') {
        state.expression = '-' + trailingNumMatch[1];
      } else {
        state.expression = before + '(-' + trailingNumMatch[1] + ')';
      }
      updateDisplay(false);
      return;
    }

    // Case 5: ends with an operator -> start negative entry
    if (endsWithBinaryOp(expr) || expr.slice(-1) === '(') {
      state.expression += '(-';
      updateDisplay(false);
    }
  }

  function handleDelete() {
    if (state.hasError) {
      clearAll();
      return;
    }

    if (state.justEvaluated) {
      state.expression = state.lastRawResult;
      state.justEvaluated = false;
    }

    if (!state.expression) {
      return;
    }

    for (var i = 0; i < FUNC_TOKENS.length; i++) {
      var fn = FUNC_TOKENS[i];
      if (state.expression.endsWith(fn)) {
        state.expression = state.expression.slice(0, -fn.length);
        updateDisplay(false);
        return;
      }
    }

    state.expression = state.expression.slice(0, -1);
    updateDisplay(false);
  }

  function handleEquals() {
    if (state.hasError) {
      clearAll();
      return;
    }

    if (!state.expression) {
      return;
    }

    // Trim trailing binary operator if user pressed '=' right after an operator
    var exprToEval = state.expression;
    while (exprToEval.length > 0 && endsWithBinaryOp(exprToEval)) {
      exprToEval = exprToEval.slice(0, -1);
    }
    if (!exprToEval) {
      return;
    }

    try {
      var value = Engine.evaluate(exprToEval, { angleMode: state.angleMode });
      var formatted = Engine.formatResult(value);
      var raw = rawNumberToString(value);

      state.expression = exprToEval;
      state.lastRawResult = raw;
      state.justEvaluated = true;
      updateDisplay(true);

      addHistoryEntry({
        id: Date.now() + Math.random(),
        expression: formatExpressionForDisplay(exprToEval),
        rawExpression: exprToEval,
        result: formatted,
        rawResult: raw,
        angleMode: state.angleMode
      });
    } catch (err) {
      showError(err && err.message ? err.message : 'Error');
    }
  }

  /* ------------------------------------------------------------------------
     History Management
     ------------------------------------------------------------------------ */

  function addHistoryEntry(entry) {
    // Avoid duplicating identical consecutive entry
    if (
      state.history.length > 0 &&
      state.history[0].rawExpression === entry.rawExpression &&
      state.history[0].rawResult === entry.rawResult &&
      state.history[0].angleMode === entry.angleMode
    ) {
      return;
    }
    state.history.unshift(entry);
    if (state.history.length > MAX_HISTORY) {
      state.history = state.history.slice(0, MAX_HISTORY);
    }
    safeSetStorage(STORAGE_KEYS.HISTORY, JSON.stringify(state.history));
    renderHistory();
  }

  function clearHistory() {
    state.history = [];
    safeSetStorage(STORAGE_KEYS.HISTORY, '[]');
    renderHistory();
  }

  function renderHistory() {
    var count = state.history.length;
    historyCountLabel.textContent = count === 1 ? '1 item' : count + ' items';

    if (count > 0) {
      historyBadge.textContent = count > 99 ? '99+' : String(count);
      historyBadge.classList.remove('hidden');
    } else {
      historyBadge.classList.add('hidden');
    }

    historyList.innerHTML = '';

    if (count === 0) {
      var emptyDiv = document.createElement('div');
      emptyDiv.className = 'history-empty';
      emptyDiv.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M3 12a9 9 0 1 0 3-6.7L3 8" />' +
        '<path d="M3 3v5h5" />' +
        '<path d="M12 7v5l3 2" />' +
        '</svg>' +
        '<p>No calculations yet</p>' +
        '<span>Your recent equations will appear here.</span>';
      historyList.appendChild(emptyDiv);
      return;
    }

    state.history.forEach(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'history-item';
      btn.setAttribute('role', 'listitem');
      btn.title = 'Click to reuse this calculation';

      var meta = document.createElement('span');
      meta.className = 'history-meta';
      meta.textContent = item.angleMode || 'DEG';

      var exprEl = document.createElement('span');
      exprEl.className = 'history-expr';
      exprEl.textContent = item.expression + ' =';

      var resEl = document.createElement('span');
      resEl.className = 'history-res';
      resEl.textContent = item.result;

      btn.appendChild(meta);
      btn.appendChild(exprEl);
      btn.appendChild(resEl);

      btn.addEventListener('click', function () {
        state.hasError = false;
        state.expression = item.rawExpression;
        state.lastRawResult = item.rawResult;
        state.justEvaluated = true;
        updateDisplay(true);
        if (window.innerWidth < 900) {
          setHistoryOpen(false);
        }
      });

      historyList.appendChild(btn);
    });
  }

  /* ------------------------------------------------------------------------
     Ripple & Press Animations
     ------------------------------------------------------------------------ */

  function spawnRipple(button, clientX, clientY) {
    var rect = button.getBoundingClientRect();
    var size = Math.max(rect.width, rect.height);
    var ripple = document.createElement('span');
    ripple.className = 'btn-ripple';
    ripple.style.width = size + 'px';
    ripple.style.height = size + 'px';

    var x = typeof clientX === 'number' ? clientX - rect.left - size / 2 : rect.width / 2 - size / 2;
    var y = typeof clientY === 'number' ? clientY - rect.top - size / 2 : rect.height / 2 - size / 2;
    ripple.style.left = x + 'px';
    ripple.style.top = y + 'px';

    button.appendChild(ripple);
    window.setTimeout(function () {
      if (ripple.parentNode) {
        ripple.parentNode.removeChild(ripple);
      }
    }, 460);
  }

  function animateButtonPress(button) {
    if (!button) return;
    button.classList.add('is-pressed');
    spawnRipple(button);
    window.setTimeout(function () {
      button.classList.remove('is-pressed');
    }, 150);
  }

  function dispatchButtonAction(button) {
    var action = button.getAttribute('data-action');
    var value = button.getAttribute('data-value');

    switch (action) {
      case 'digit':
        handleDigit(value);
        break;
      case 'decimal':
        handleDecimal();
        break;
      case 'operator':
        handleOperator(value);
        break;
      case 'percent':
        handlePercent();
        break;
      case 'square':
        handleSquare();
        break;
      case 'func':
        handleFunction(value);
        break;
      case 'const':
        handleConstant(value);
        break;
      case 'paren':
        handleParen(value);
        break;
      case 'sign':
        handleToggleSign();
        break;
      case 'delete':
        handleDelete();
        break;
      case 'clear':
        clearAll();
        break;
      case 'equals':
        handleEquals();
        break;
    }
  }

  /* ------------------------------------------------------------------------
     Event Listeners
     ------------------------------------------------------------------------ */

  allCalcButtons.forEach(function (btn) {
    btn.addEventListener('pointerdown', function (e) {
      spawnRipple(btn, e.clientX, e.clientY);
    });

    btn.addEventListener('click', function () {
      dispatchButtonAction(btn);
    });
  });

  scientificToggle.addEventListener('click', function () {
    setScientificMode(!state.scientificMode);
  });

  angleToggle.addEventListener('click', function () {
    setAngleMode(state.angleMode === 'DEG' ? 'RAD' : 'DEG');
  });

  themeToggle.addEventListener('click', function () {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  });

  historyToggle.addEventListener('click', function () {
    setHistoryOpen(!state.historyOpen);
  });

  closeHistoryBtn.addEventListener('click', function () {
    setHistoryOpen(false);
  });

  historyBackdrop.addEventListener('click', function () {
    setHistoryOpen(false);
  });

  clearHistoryBtn.addEventListener('click', clearHistory);

  copyResultBtn.addEventListener('click', function () {
    var text = resultDisplay.textContent;
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        copyResultBtn.textContent = 'Copied!';
        copyResultBtn.classList.add('copied');
        window.setTimeout(function () {
          copyResultBtn.textContent = 'Copy';
          copyResultBtn.classList.remove('copied');
        }, 1400);
      }).catch(function () {});
    }
  });

  /* ------------------------------------------------------------------------
     Full Keyboard Support
     ------------------------------------------------------------------------ */

  function findButtonByKey(key) {
    return document.querySelector('.calc-btn[data-key="' + CSS.escape(key) + '"]');
  }

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }

    var key = e.key;

    if (key >= '0' && key <= '9') {
      e.preventDefault();
      animateButtonPress(findButtonByKey(key));
      handleDigit(key);
      return;
    }

    if (key === '.' || key === ',') {
      e.preventDefault();
      animateButtonPress(findButtonByKey('.'));
      handleDecimal();
      return;
    }

    if (key === '+') {
      e.preventDefault();
      animateButtonPress(findButtonByKey('+'));
      handleOperator('+');
      return;
    }

    if (key === '-') {
      e.preventDefault();
      animateButtonPress(findButtonByKey('-'));
      handleOperator('-');
      return;
    }

    if (key === '*') {
      e.preventDefault();
      animateButtonPress(findButtonByKey('*'));
      handleOperator('×');
      return;
    }

    if (key === '/') {
      e.preventDefault();
      animateButtonPress(findButtonByKey('/'));
      handleOperator('÷');
      return;
    }

    if (key === '%') {
      e.preventDefault();
      animateButtonPress(findButtonByKey('%'));
      handlePercent();
      return;
    }

    if (key === '^') {
      e.preventDefault();
      if (!state.scientificMode) setScientificMode(true);
      animateButtonPress(findButtonByKey('^'));
      handleOperator('^');
      return;
    }

    if (key === '(' || key === ')') {
      e.preventDefault();
      if (!state.scientificMode) setScientificMode(true);
      animateButtonPress(findButtonByKey(key));
      handleParen(key);
      return;
    }

    if (key === 'Enter' || key === '=') {
      e.preventDefault();
      animateButtonPress(findButtonByKey('Enter'));
      handleEquals();
      return;
    }

    if (key === 'Backspace') {
      e.preventDefault();
      animateButtonPress(findButtonByKey('Backspace'));
      handleDelete();
      return;
    }

    if (key === 'Escape' || key === 'Delete') {
      e.preventDefault();
      animateButtonPress(findButtonByKey('Escape'));
      clearAll();
      return;
    }

    // Quick keyboard shortcuts for scientific & UI actions
    var lower = key.toLowerCase();
    if (lower === 's') {
      e.preventDefault();
      setScientificMode(!state.scientificMode);
    } else if (lower === 'h') {
      e.preventDefault();
      setHistoryOpen(!state.historyOpen);
    } else if (lower === 't') {
      e.preventDefault();
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    } else if (lower === 'r') {
      e.preventDefault();
      if (!state.scientificMode) setScientificMode(true);
      animateButtonPress(findButtonByKey('r'));
      handleFunction('√(');
    } else if (lower === 'p') {
      e.preventDefault();
      if (!state.scientificMode) setScientificMode(true);
      animateButtonPress(findButtonByKey('p'));
      handleConstant('π');
    }
  });

  // Initialize app
  loadPreferences();
  updateDisplay(false);
})();
