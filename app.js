/* Secure Login Demo - vanilla JS
  Teaches:
  - Real-time password strength and guidance
  - Client-side validation
  - Mock brute-force lockout after repeated failures
  Notes:
  - Client-side checks help users, but real security requires server-side validation.
*/

const form = document.getElementById("loginForm");
const emailEl = document.getElementById("email");
const pwEl = document.getElementById("password");
const togglePw = document.getElementById("togglePw");
const meterEl = document.getElementById("meter");
const strengthLabel = document.getElementById("strengthLabel");
const adviceList = document.getElementById("adviceList");
const formMsg = document.getElementById("formMsg");
const loginBtn = document.getElementById("loginBtn");
const resetBtn = document.getElementById("resetBtn");
const formCard = document.getElementById("formCard");

const LOCK_WINDOW_MS = 30 * 1000; // 30 seconds
const MAX_ATTEMPTS = 3;
const PASSING_SCORE = 4; // 0..6 scale
const LS_KEYS = {
    FAILS: "secureLoginFails",
    LOCK_UNTIL: "secureLoginLockUntil"
};

// Demo-only correct credentials
const DEMO_EMAIL = "demo@example.com";
const DEMO_PASS = "CorrectHorseBatteryStaple!";

// Small local list to flag as weak patterns (demo)
const COMMON_WORDS = [
    "password","qwerty","letmein","welcome","football",
    "admin","summer","iloveyou","dragon","monkey","abc123"
];

// Prevent pasting into password field (controversial in real apps)
pwEl.addEventListener("paste", (e) => {
    e.preventDefault();
    announce("For demo, pasting into the password field is disabled.");
});
pwEl.addEventListener("drop", (e) => e.preventDefault());

// Toggle show/hide password
togglePw.addEventListener("click", () => {
    const showing = pwEl.type === "text";
    pwEl.type = showing ? "password" : "text";
    togglePw.setAttribute("aria-pressed", String(!showing));
    togglePw.textContent = showing ? "Show" : "Hide";
    togglePw.setAttribute("aria-label", showing ? "Show password" : "Hide password");
    pwEl.focus();
});

// Real-time strength evaluation
pwEl.addEventListener("input", onPasswordInput);
emailEl.addEventListener("input", clearMsg);
resetBtn.addEventListener("click", () => {
    form.reset();
    clearMsg();
    renderStrength({score:0, label:"—", pct:0, advice:[]});
    saveState({fails:0}); // soft reset of attempts for a fresh demo run
    unlockIfExpired(true);
});

form.addEventListener("submit", (e) => {
    e.preventDefault();
    clearMsg();

    // Block if locked
    if (isLocked()) {
        applyLockState();
        return;
    }

    // Validate fields
    if (!emailEl.value) {
        setMsg("Enter your email.");
        emailEl.focus();
        return;
    }
    const evalRes = evaluatePassword(pwEl.value, emailEl.value);
    if (evalRes.score < PASSING_SCORE) {
        setMsg("Choose a stronger password before continuing.");
        renderStrength(evalRes);
        pwEl.focus();
        return;
    }

    // Mock authentication
    const ok = emailEl.value.trim().toLowerCase() === DEMO_EMAIL &&
               pwEl.value === DEMO_PASS;

    if (ok) {
        setMsg("Login successful. In a real app, this would redirect after server validation.");
        saveState({fails:0});
    } else {
        const fails = getFails() + 1;
        saveState({fails});
        if (fails >= MAX_ATTEMPTS) {
            const until = Date.now() + LOCK_WINDOW_MS;
            localStorage.setItem(LS_KEYS.LOCK_UNTIL, String(until));
            setMsg(`Too many failed attempts. Locked for ${LOCK_WINDOW_MS / 1000} seconds.`);
            applyLockState();
        } else {
            setMsg(`Login failed. Attempts remaining: ${MAX_ATTEMPTS - fails}`);
        }
    }
});

function onPasswordInput(){
    const res = evaluatePassword(pwEl.value, emailEl.value);
    renderStrength(res);
    if (res.score < PASSING_SCORE) {
        loginBtn.disabled = true;
    } else {
        loginBtn.disabled = false;
    }
}

function evaluatePassword(pw, email){
    // Score 0..6: length, variety, common words, repeats, email overlap, dictionary-ish
    let score = 0;
    const advice = [];

    const len = pw.length;
    if (len >= 16) { score+=2; } else if (len >= 12) { score+=1; }
    else if (len <= 8 && len > 0) { advice.push("Use at least 12 characters, 16 is better."); }

    const hasLower = /[a-z]/.test(pw);
    const hasUpper = /[A-Z]/.test(pw);
    const hasDigit = /\d/.test(pw);
    const hasSymbol = /[^A-Za-z0-9]/.test(pw);
    const varietyCount = [hasLower,hasUpper,hasDigit,hasSymbol].filter(Boolean).length;
    if (varietyCount >= 3) { score+=2; }
    else if (varietyCount === 2) { score+=1; }
    if (varietyCount < 3) advice.push("Mix upper, lower, numbers, and symbols.");

    // Penalize obvious patterns and common words
    const lowerPw = pw.toLowerCase();
    if (COMMON_WORDS.some(w => lowerPw.includes(w))) {
        advice.push("Avoid common words like “password” or “welcome”.");
    } else {
        score += 1;
    }

    // Penalize repeats or sequences
    if (/(.)\1{2,}/.test(pw) || /(0123|1234|abcd|qwerty)/i.test(pw)) {
        advice.push("Avoid repeating characters or sequences.");
    } else if (pw) {
        score += 1;
    }

    // Penalize use of email local part
    const local = (email || "").split("@")[0]?.toLowerCase();
    if (local && local.length >= 3 && lowerPw.includes(local)) {
        advice.push("Do not include your name or email in the password.");
    } else if (pw) {
        score += 0; // no bonus, just no penalty
    }

    // Clamp score 0..6
    score = Math.max(0, Math.min(6, score));

    // Map to label and percent
    let label = "Very weak";
    let pct = 10;
    if (score >= 6) { label = "Excellent"; pct = 100; }
    else if (score === 5) { label = "Strong"; pct = 85; }
    else if (score === 4) { label = "Good"; pct = 70; }
    else if (score === 3) { label = "Fair"; pct = 50; }
    else if (score === 2) { label = "Weak"; pct = 35; }
    else if (score <= 1) { label = "Very weak"; pct = 20; }
    if (!pw) { label = "—"; pct = 0; advice.length = 0; }

    // Provide focused, non-duplicated tips
    const uniqAdvice = [...new Set(advice)].slice(0, 4);

    return { score, label, pct, advice: uniqAdvice };
}

function renderStrength({score, label, pct, advice}){
    strengthLabel.textContent = `Strength: ${label}`;
    meterEl.style.width = `${pct}%`;
    meterEl.style.background = pct >= 85 ? "#2e7d32" : pct >= 70 ? "#689f38" : pct >= 50 ? "#f9a825" : "#c62828";
    adviceList.innerHTML = "";
    advice.forEach(tip => {
        const li = document.createElement("li");
        li.textContent = tip;
        adviceList.appendChild(li);
    });
}

function setMsg(msg){
    formMsg.textContent = msg;
}

function clearMsg(){
    formMsg.textContent = "";
}

function getFails(){
    const v = Number(localStorage.getItem(LS_KEYS.FAILS));
    return Number.isFinite(v) ? v : 0;
}

function saveState({fails}){
    if (typeof fails === "number") localStorage.setItem(LS_KEYS.FAILS, String(fails));
}

function isLocked(){
    const until = Number(localStorage.getItem(LS_KEYS.LOCK_UNTIL) || 0);
    return Date.now() < until;
}

function applyLockState(){
    const until = Number(localStorage.getItem(LS_KEYS.LOCK_UNTIL) || 0);
    const remain = Math.max(0, Math.ceil((until - Date.now()) / 1000));
    formCard.classList.add("locked");
    loginBtn.disabled = true;
    setMsg(remain > 0 ? `Locked. Try again in ${remain} seconds.` : "Locked.");
    const t = setInterval(() => {
        if (!isLocked()){
            clearInterval(t);
            formCard.classList.remove("locked");
            loginBtn.disabled = false;
            localStorage.removeItem(LS_KEYS.LOCK_UNTIL);
            setMsg("You can try again now.");
        } else {
            const r = Math.max(0, Math.ceil((Number(localStorage.getItem(LS_KEYS.LOCK_UNTIL)) - Date.now())/1000));
            setMsg(`Locked. Try again in ${r} seconds.`);
        }
    }, 500);
}

function unlockIfExpired(force=false){
    if (force || !isLocked()){
        formCard.classList.remove("locked");
        loginBtn.disabled = false;
        localStorage.removeItem(LS_KEYS.LOCK_UNTIL);
    }
}

// On load: restore lock state if needed
(function init(){
    renderStrength({score:0, label:"—", pct:0, advice:[]});
    if (isLocked()) applyLockState();
})();

// Simple polite announcer
function announce(text){
    formMsg.textContent = text;
}
