/* =========================================================
   1. DOM References
   Grab the elements we need to read from and update.
   ========================================================= */
const expressionEl = document.getElementById("expression");
const resultEl = document.getElementById("result");
const keypadEl = document.querySelector(".keypad");

/* =========================================================
   2. Calculator State
   - tokens: alternates numbers and operators, e.g. ["12", "+", "3"]
   - justEvaluated: true right after pressing "="
   - lastExpression: remembers the expression shown on the top line
   - errorMessage: stores friendly error text like "Cannot divide by 0"
   ========================================================= */
const state = {
  tokens: [],
  justEvaluated: false,
  lastExpression: "",
  errorMessage: null,
};

const OPERATORS = new Set(["+", "-", "*", "/"]);
const DISPLAY_SYMBOLS = {
  "*": "×",
  "/": "÷",
};

const DIVIDE_BY_ZERO_MSG = "Cannot divide by 0";

/* =========================================================
   3. Helper Functions
   Small reusable utilities for formatting and checking input.
   ========================================================= */
function isOperator(value) {
  return OPERATORS.has(value);
}

// Convert internal operator tokens (*, /) into readable symbols (×, ÷)
function formatExpression(tokens) {
  return tokens
    .map((token) => DISPLAY_SYMBOLS[token] || token)
    .join(" ");
}

// Clean up floating-point artifacts like 0.1 + 0.2 = 0.30000000000000004
function formatNumber(value) {
  if (Object.is(value, -0) || value === 0) {
    return "0";
  }

  const abs = Math.abs(value);
  // Switch to clean scientific notation for extremely large or tiny numbers
  if (abs >= 1e12 || abs < 1e-9) {
    return Number(value.toPrecision(10)).toString();
  }

  return String(Number(value.toPrecision(12)));
}

function resetState() {
  state.tokens = [];
  state.justEvaluated = false;
  state.lastExpression = "";
  state.errorMessage = null;
}

/* =========================================================
   4. Safe Expression Evaluator (No eval!)
   Uses a simple two-pass algorithm to follow standard math
   order of operations: multiplication/division first,
   then addition/subtraction.
   ========================================================= */
function evaluateTokens(rawTokens) {
  const working = [...rawTokens];

  // Drop a trailing operator (e.g. "5 +") or an unfinished unary "-"
  while (
    working.length > 0 &&
    (isOperator(working[working.length - 1]) ||
      working[working.length - 1] === "-")
  ) {
    working.pop();
  }

  if (working.length === 0) {
    return { ok: true, value: 0, empty: true };
  }

  // Pass 1: resolve * and /, leaving + and - for Pass 2
  const firstNumber = Number(working[0]);
  if (!Number.isFinite(firstNumber)) {
    return { ok: false, error: "Error" };
  }

  const reduced = [firstNumber];

  for (let i = 1; i < working.length; i += 2) {
    const op = working[i];
    const right = Number(working[i + 1]);

    if (!Number.isFinite(right)) {
      return { ok: false, error: "Error" };
    }

    if (op === "*") {
      reduced[reduced.length - 1] *= right;
    } else if (op === "/") {
      if (right === 0) {
        return { ok: false, error: DIVIDE_BY_ZERO_MSG };
      }
      reduced[reduced.length - 1] /= right;
    } else {
      reduced.push(op, right);
    }
  }

  // Pass 2: resolve + and - from left to right
  let total = reduced[0];
  for (let i = 1; i < reduced.length; i += 2) {
    const op = reduced[i];
    const right = reduced[i + 1];

    if (op === "+") {
      total += right;
    } else if (op === "-") {
      total -= right;
    }
  }

  if (!Number.isFinite(total)) {
    return { ok: false, error: "Error" };
  }

  return { ok: true, value: total, empty: false };
}

/* =========================================================
   5. Input Handlers
   Each function handles one category of calculator input.
   ========================================================= */
function handleDigit(digit) {
  if (state.errorMessage || state.justEvaluated) {
    resetState();
  }

  const lastIndex = state.tokens.length - 1;
  const last = state.tokens[lastIndex];

  // Start a new number token if empty or right after an operator
  if (state.tokens.length === 0 || isOperator(last)) {
    state.tokens.push(digit);
  } else if (last === "0") {
    // Replace a lone leading zero instead of producing "05"
    state.tokens[lastIndex] = digit;
  } else if (last === "-0") {
    state.tokens[lastIndex] = "-" + digit;
  } else {
    state.tokens[lastIndex] += digit;
  }

  updateDisplay();
}

function handleDecimal() {
  if (state.errorMessage || state.justEvaluated) {
    resetState();
  }

  const lastIndex = state.tokens.length - 1;
  const last = state.tokens[lastIndex];

  if (state.tokens.length === 0 || isOperator(last)) {
    state.tokens.push("0.");
  } else if (last === "-") {
    state.tokens[lastIndex] = "-0.";
  } else if (!last.includes(".")) {
    // Only allow one decimal point per number
    state.tokens[lastIndex] += ".";
  }

  updateDisplay();
}

function handleOperator(op) {
  if (state.errorMessage) {
    return;
  }

  // Pressing an operator after "=" continues from the previous result
  state.justEvaluated = false;

  const lastIndex = state.tokens.length - 1;
  const last = state.tokens[lastIndex];

  if (state.tokens.length === 0) {
    // Allow starting with a negative number
    if (op === "-") {
      state.tokens.push("-");
      updateDisplay();
    }
    return;
  }

  // If only a starting "-" exists, ignore replacing it with another operator
  if (state.tokens.length === 1 && last === "-") {
    return;
  }

  if (isOperator(last)) {
    // Replace the previous operator when operators are pressed repeatedly
    state.tokens[lastIndex] = op;
  } else {
    // Trim a dangling decimal point (e.g. "5." becomes "5") before the operator
    if (last.endsWith(".")) {
      state.tokens[lastIndex] = last.slice(0, -1);
    }
    state.tokens.push(op);
  }

  updateDisplay();
}

function handlePercent() {
  if (state.errorMessage || state.tokens.length === 0) {
    return;
  }

  const lastIndex = state.tokens.length - 1;
  const last = state.tokens[lastIndex];

  // Percent applies only to a complete number token
  if (isOperator(last) || last === "-") {
    return;
  }

  const numericValue = Number(last);
  if (!Number.isFinite(numericValue)) {
    return;
  }

  state.tokens[lastIndex] = formatNumber(numericValue / 100);
  state.justEvaluated = false;
  updateDisplay();
}

function handleDelete() {
  if (state.errorMessage) {
    resetState();
    updateDisplay();
    return;
  }

  state.justEvaluated = false;

  if (state.tokens.length === 0) {
    return;
  }

  const lastIndex = state.tokens.length - 1;
  const last = state.tokens[lastIndex];

  // Remove the whole operator token or single-character number
  if (isOperator(last) || last.length <= 1) {
    state.tokens.pop();
  } else {
    state.tokens[lastIndex] = last.slice(0, -1);
  }

  updateDisplay();
}

function handleClear() {
  resetState();
  updateDisplay();
}

function handleEquals() {
  if (state.errorMessage) {
    resetState();
    updateDisplay();
    return;
  }

  if (state.tokens.length === 0) {
    return;
  }

  // Keep a clean copy of the expression without trailing operators
  const displayTokens = [...state.tokens];
  while (
    displayTokens.length > 0 &&
    (isOperator(displayTokens[displayTokens.length - 1]) ||
      displayTokens[displayTokens.length - 1] === "-")
  ) {
    displayTokens.pop();
  }

  if (displayTokens.length === 0) {
    return;
  }

  const expressionText = formatExpression(displayTokens);
  const outcome = evaluateTokens(displayTokens);

  state.lastExpression = expressionText;

  if (!outcome.ok) {
    state.errorMessage = outcome.error;
    state.tokens = [];
    state.justEvaluated = false;
  } else {
    const formatted = formatNumber(outcome.value);
    state.tokens = [formatted];
    state.justEvaluated = true;
  }

  updateDisplay();
}

function handleAction(action) {
  switch (action) {
    case "clear":
      handleClear();
      break;
    case "delete":
      handleDelete();
      break;
    case "percent":
      handlePercent();
      break;
    case "equals":
      handleEquals();
      break;
    default:
      break;
  }
}

/* =========================================================
   6. Display Rendering
   Updates both display lines and scales font size to fit.
   ========================================================= */
function updateResultSize(text, isError) {
  resultEl.classList.remove("is-medium", "is-small", "is-error");

  if (isError) {
    resultEl.classList.add("is-error");
  } else if (text.length > 16) {
    resultEl.classList.add("is-small");
  } else if (text.length > 11) {
    resultEl.classList.add("is-medium");
  }
}

function updateDisplay() {
  let expressionText = "";
  let resultText = "0";
  let isError = false;

  if (state.errorMessage) {
    // Locked error state after pressing "=" (e.g., 9 ÷ 0)
    expressionText = state.lastExpression;
    resultText = state.errorMessage;
    isError = true;
  } else if (state.justEvaluated) {
    // Final result state after pressing "="
    expressionText = `${state.lastExpression} =`;
    resultText = state.tokens[0] ?? "0";
  } else if (state.tokens.length > 0) {
    // Live typing state: show expression on top and preview on bottom
    expressionText = formatExpression(state.tokens);

    if (state.tokens.length === 1) {
      // Preserve raw typing such as "0.", "3.10", or "-"
      resultText = state.tokens[0];
    } else {
      const preview = evaluateTokens(state.tokens);
      if (!preview.ok) {
        resultText = preview.error;
        isError = true;
      } else {
        resultText = formatNumber(preview.value);
      }
    }
  }

  expressionEl.textContent = expressionText;
  resultEl.textContent = resultText;
  updateResultSize(resultText, isError);

  // Keep the newest typed characters visible on long expressions
  expressionEl.scrollLeft = expressionEl.scrollWidth;
  resultEl.scrollLeft = resultEl.scrollWidth;
}

/* =========================================================
   7. Visual Press Feedback for Keyboard Input
   Briefly animates the matching on-screen button.
   ========================================================= */
function flashButton(type, value) {
  const button = keypadEl.querySelector(
    `button[data-type="${type}"][data-value="${value}"]`
  );
  if (!button) {
    return;
  }

  button.classList.add("is-pressed");
  window.setTimeout(() => {
    button.classList.remove("is-pressed");
  }, 120);
}

/* =========================================================
   8. Event Listeners (Mouse/Touch + Keyboard)
   ========================================================= */
// Use event delegation so one listener handles every button click
keypadEl.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) {
    return;
  }

  const { type, value } = button.dataset;

  if (type === "digit") {
    handleDigit(value);
  } else if (type === "decimal") {
    handleDecimal();
  } else if (type === "operator") {
    handleOperator(value);
  } else if (type === "action") {
    handleAction(value);
  }
});

// Full keyboard support for typing expressions and controlling the calculator
document.addEventListener("keydown", (event) => {
  // Let browser shortcuts like Ctrl+R or Ctrl+C work normally
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }

  const key = event.key;

  if (/^[0-9]$/.test(key)) {
    event.preventDefault();
    flashButton("digit", key);
    handleDigit(key);
  } else if (key === ".") {
    event.preventDefault();
    flashButton("decimal", ".");
    handleDecimal();
  } else if (isOperator(key)) {
    // Prevent "/" from opening the browser's quick-find bar
    event.preventDefault();
    flashButton("operator", key);
    handleOperator(key);
  } else if (key === "%") {
    event.preventDefault();
    flashButton("action", "percent");
    handlePercent();
  } else if (key === "Enter" || key === "=") {
    // Prevent Enter from re-clicking a previously focused button
    event.preventDefault();
    flashButton("action", "equals");
    handleEquals();
  } else if (key === "Backspace") {
    event.preventDefault();
    flashButton("action", "delete");
    handleDelete();
  } else if (key === "Escape") {
    event.preventDefault();
    flashButton("action", "clear");
    handleClear();
  }
});

// Render the initial state cleanly on page load
updateDisplay();
