const STORAGE_KEY = 'habitly_habits';
const QUOTE_API_URL = 'https://dummyjson.com/quotes/random';

const FALLBACK_QUOTES = [
  { quote: 'Small daily improvements over time lead to stunning results.', author: 'Robin Sharma' },
  { quote: 'We are what we repeatedly do. Excellence, then, is not an act, but a habit.', author: 'Will Durant' },
  { quote: 'Success is the sum of small efforts, repeated day in and day out.', author: 'Robert Collier' },
  { quote: 'You do not rise to the level of your goals. You fall to the level of your systems.', author: 'James Clear' },
  { quote: 'Consistency is what transforms average into excellence.', author: 'Unknown' },
  { quote: 'A journey of a thousand miles begins with a single step.', author: 'Lao Tzu' }
];

const DEFAULT_HABIT_TEMPLATES = [
  { name: 'Drink water', emoji: '💧', daysAgoList: [0, 1, 2, 3, 4] },
  { name: 'Read 20 pages', emoji: '📚', daysAgoList: [0, 1, 2, 4, 6] },
  { name: 'Morning run', emoji: '🏃', daysAgoList: [1, 2, 5] },
  { name: 'Meditate', emoji: '🧘', daysAgoList: [0, 1, 3, 6] },
  { name: 'Code for 1 hour', emoji: '💻', daysAgoList: [2, 3, 4, 5] },
  { name: 'DSA Practice', emoji: '🧠', daysAgoList: [1, 4] }
];

const elements = {
  todayDate: document.getElementById('today-date'),
  quoteText: document.getElementById('quote-text'),
  quoteAuthor: document.getElementById('quote-author'),
  quoteRefreshBtn: document.getElementById('quote-refresh-btn'),
  statDone: document.getElementById('stat-done'),
  statBestStreak: document.getElementById('stat-best-streak'),
  statWeekRate: document.getElementById('stat-week-rate'),
  weeklyChart: document.getElementById('weekly-chart'),
  habitForm: document.getElementById('habit-form'),
  habitInput: document.getElementById('habit-input'),
  habitError: document.getElementById('habit-error'),
  filterButtons: Array.from(document.querySelectorAll('.filter-btn')),
  habitsGrid: document.getElementById('habits-grid'),
  deleteDialog: document.getElementById('delete-dialog'),
  deleteDialogText: document.getElementById('delete-dialog-text')
};

let habits = [];
let currentFilter = 'all';
let pendingDeleteId = null;
let lastFallbackIndex = -1;

// Date & utility helpers
function getDateString(daysAgo = 0) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toLocaleDateString('en-CA');
}

function getTodayDate() {
  return getDateString(0);
}

function getLastSevenDays() {
  const days = [];
  for (let daysAgo = 6; daysAgo >= 0; daysAgo -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    days.push({
      date: d.toLocaleDateString('en-CA'),
      label: d.toLocaleDateString('en-US', { weekday: 'short' }),
      fullLabel: d.toLocaleDateString('en-US', { weekday: 'long' }),
      isToday: daysAgo === 0
    });
  }
  return days;
}

function formatDisplayDate(date = new Date()) {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

function formatDaysLabel(count) {
  return `${count} ${count === 1 ? 'day' : 'days'}`;
}

function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `habit-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isCompletedToday(habit, today) {
  return Array.isArray(habit.completedDates) && habit.completedDates.includes(today);
}

// Pure streak & weekly analytics functions
function calculateStreak(completedDates) {
  if (!Array.isArray(completedDates) || completedDates.length === 0) {
    return 0;
  }

  const dateSet = new Set(completedDates);
  const today = getDateString(0);
  let daysAgo = dateSet.has(today) ? 0 : 1;
  let streak = 0;

  while (dateSet.has(getDateString(daysAgo))) {
    streak += 1;
    daysAgo += 1;
  }

  return streak;
}

function calculateBestStreak(list) {
  if (list.length === 0) return 0;
  return list.reduce((best, habit) => Math.max(best, calculateStreak(habit.completedDates)), 0);
}

function buildWeeklyData(list) {
  const total = list.length;
  return getLastSevenDays().map((day) => {
    const completed = total === 0
      ? 0
      : list.filter((habit) => habit.completedDates.includes(day.date)).length;
    const percent = total === 0 ? 0 : Math.round((completed / total) * 100);

    return { ...day, completed, total, percent };
  });
}

function calculateWeeklyRate(weeklyData) {
  const totalPossible = weeklyData.reduce((sum, day) => sum + day.total, 0);
  if (totalPossible === 0) return 0;
  const totalCompleted = weeklyData.reduce((sum, day) => sum + day.completed, 0);
  return Math.round((totalCompleted / totalPossible) * 100);
}

function getFilteredHabits(list, filter, today) {
  if (filter === 'done') {
    return list.filter((habit) => isCompletedToday(habit, today));
  }
  if (filter === 'pending') {
    return list.filter((habit) => !isCompletedToday(habit, today));
  }
  return list;
}

// Initial seed & persistence
function createDefaultHabits() {
  return DEFAULT_HABIT_TEMPLATES.map((template) => ({
    id: createId(),
    name: template.name,
    emoji: template.emoji,
    completedDates: template.daysAgoList.map((daysAgo) => getDateString(daysAgo))
  }));
}

function normalizeHabit(item) {
  if (!item || typeof item !== 'object') return null;
  const name = typeof item.name === 'string' ? item.name.trim() : '';
  if (!name) return null;

  const emoji = typeof item.emoji === 'string' && item.emoji.trim() ? item.emoji.trim() : '✨';
  const id = item.id !== undefined && item.id !== null ? String(item.id) : createId();
  const completedDates = Array.isArray(item.completedDates)
    ? [...new Set(item.completedDates.filter((date) => typeof date === 'string'))]
    : [];

  return { id, name, emoji, completedDates };
}

function loadHabits() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      return createDefaultHabits();
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return createDefaultHabits();
    }
    return parsed.map(normalizeHabit).filter(Boolean);
  } catch (error) {
    console.warn('Could not load habits from localStorage:', error);
    return createDefaultHabits();
  }
}

function saveHabits(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch (error) {
    console.warn('Could not save habits to localStorage:', error);
  }
}

function commitHabits(nextHabits) {
  habits = nextHabits;
  saveHabits(habits);
  renderHabits(habits);
}

// Validation & inline error helpers
function setFormError(message) {
  elements.habitError.textContent = message;
  const hasError = Boolean(message);
  elements.habitInput.setAttribute('aria-invalid', String(hasError));

  if (hasError) {
    elements.habitInput.setAttribute('aria-describedby', elements.habitError.id);
  } else {
    elements.habitInput.removeAttribute('aria-describedby');
  }
}

function validateHabitName(rawName, existingHabits) {
  const name = rawName.trim();
  if (!name) {
    return { valid: false, name: '', message: 'Please enter a habit name before adding.' };
  }

  const normalized = name.toLowerCase();
  const isDuplicate = existingHabits.some((habit) => habit.name.trim().toLowerCase() === normalized);
  if (isDuplicate) {
    return { valid: false, name, message: `"${name}" is already in your habits list.` };
  }

  return { valid: true, name, message: '' };
}

function getSelectedEmoji() {
  const selected = elements.habitForm.querySelector('input[name="habitEmoji"]:checked');
  return selected ? selected.value : '💧';
}

// Rendering
function createEmptyState(filter, hasHabits) {
  if (!hasHabits) {
    return `
      <div class="empty-state">
        <div class="empty-state-icon" aria-hidden="true">🌱</div>
        <h3 class="empty-state-title">No habits yet</h3>
        <p class="empty-state-text">Add your first habit above to start building your daily routine.</p>
      </div>
    `;
  }

  if (filter === 'done') {
    return `
      <div class="empty-state">
        <div class="empty-state-icon" aria-hidden="true">⏳</div>
        <h3 class="empty-state-title">No habits completed yet today</h3>
        <p class="empty-state-text">Switch to All or Pending to check off your first habit for today.</p>
      </div>
    `;
  }

  return `
    <div class="empty-state">
      <div class="empty-state-icon" aria-hidden="true">🎉</div>
      <h3 class="empty-state-title">All caught up for today!</h3>
      <p class="empty-state-text">You have completed every habit on your list. Great work!</p>
    </div>
  `;
}

function createHabitCard(habit, today = getTodayDate()) {
  const done = isCompletedToday(habit, today);
  const streak = calculateStreak(habit.completedDates);
  const safeId = escapeHtml(habit.id);
  const safeName = escapeHtml(habit.name);
  const safeEmoji = escapeHtml(habit.emoji);
  const streakUnit = streak === 1 ? 'day' : 'days';
  const streakAriaLabel = `${streak} ${streakUnit} streak`;

  return `
    <article class="habit-card${done ? ' completed' : ''}" data-id="${safeId}">
      <div class="habit-header">
        <div class="habit-info">
          <div class="habit-icon" aria-hidden="true">${safeEmoji}</div>
          <div class="habit-details">
            <h3 class="habit-title">${safeName}</h3>
            <p class="habit-streak${streak === 0 ? ' is-zero' : ''}" aria-label="${streakAriaLabel}">
              <span aria-hidden="true">🔥</span> <strong>${streak}</strong> ${streakUnit}
            </p>
          </div>
        </div>
        <button
          type="button"
          class="delete-btn"
          data-action="delete"
          data-id="${safeId}"
          aria-label="Delete ${safeName}"
          title="Delete habit"
        >🗑️</button>
      </div>
      <button
        type="button"
        class="habit-btn${done ? ' done' : ''}"
        data-action="toggle"
        data-id="${safeId}"
        aria-pressed="${done}"
      >${done ? '✓ Completed' : 'Complete'}</button>
    </article>
  `;
}

function renderWeeklyChart(weeklyData) {
  elements.weeklyChart.innerHTML = weeklyData.map((day) => {
    const dayClasses = `chart-day${day.isToday ? ' is-today' : ''}`;
    const fillClasses = `chart-bar-fill${day.percent === 0 ? ' is-zero' : ''}`;
    const dayText = day.isToday ? `${day.fullLabel} (Today)` : day.fullLabel;
    const ariaLabel = `${dayText}: ${day.percent}% completed (${day.completed} of ${day.total} habits)`;

    return `
      <li class="${dayClasses}" ${day.isToday ? 'aria-current="date"' : ''} aria-label="${ariaLabel}" title="${ariaLabel}">
        <span class="chart-percent" aria-hidden="true">${day.percent}%</span>
        <div class="chart-bar-track" aria-hidden="true">
          <div class="${fillClasses}" style="height: ${day.percent}%"></div>
        </div>
        <span class="chart-label" aria-hidden="true">${day.label}</span>
      </li>
    `;
  }).join('');
}

function updateSummary(list, weeklyData, today) {
  const total = list.length;
  const doneCount = list.filter((habit) => isCompletedToday(habit, today)).length;
  const bestStreak = calculateBestStreak(list);
  const weekRate = calculateWeeklyRate(weeklyData);

  elements.statDone.textContent = `${doneCount}/${total}`;
  elements.statBestStreak.textContent = formatDaysLabel(bestStreak);
  elements.statWeekRate.textContent = `${weekRate}%`;
}

function updateFilterControls(list, today) {
  const doneCount = list.filter((habit) => isCompletedToday(habit, today)).length;
  const counts = {
    all: list.length,
    done: doneCount,
    pending: list.length - doneCount
  };

  elements.filterButtons.forEach((button) => {
    const filter = button.dataset.filter;
    const isActive = filter === currentFilter;
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-pressed', String(isActive));

    const badge = button.querySelector('.filter-count');
    if (badge && Object.hasOwn(counts, filter)) {
      badge.textContent = String(counts[filter]);
    }
  });
}

function renderHabits(list = habits) {
  const today = getTodayDate();
  const weeklyData = buildWeeklyData(list);

  updateSummary(list, weeklyData, today);
  renderWeeklyChart(weeklyData);
  updateFilterControls(list, today);

  const visibleHabits = getFilteredHabits(list, currentFilter, today);
  if (visibleHabits.length === 0) {
    elements.habitsGrid.innerHTML = createEmptyState(currentFilter, list.length > 0);
    return;
  }

  elements.habitsGrid.innerHTML = visibleHabits.map((habit) => createHabitCard(habit, today)).join('');
}

// Habit actions
function addHabit(name, emoji) {
  const newHabit = {
    id: createId(),
    name,
    emoji,
    completedDates: []
  };
  commitHabits([...habits, newHabit]);
}

function toggleHabitToday(id) {
  const today = getTodayDate();
  const nextHabits = habits.map((habit) => {
    if (habit.id !== id) return habit;

    const alreadyDone = isCompletedToday(habit, today);
    const updatedDates = alreadyDone
      ? habit.completedDates.filter((date) => date !== today)
      : [...habit.completedDates, today];

    return { ...habit, completedDates: updatedDates };
  });

  commitHabits(nextHabits);
}

function deleteHabit(id) {
  commitHabits(habits.filter((habit) => habit.id !== id));
}

function openDeleteConfirm(id) {
  const habit = habits.find((item) => item.id === id);
  if (!habit) return;

  pendingDeleteId = id;
  elements.deleteDialogText.textContent = `Are you sure you want to remove "${habit.emoji} ${habit.name}"? This cannot be undone.`;

  if (typeof elements.deleteDialog.showModal === 'function') {
    elements.deleteDialog.showModal();
  } else if (window.confirm(`Delete "${habit.name}"?`)) {
    deleteHabit(id);
    pendingDeleteId = null;
  }
}

// Daily quote
function getRandomFallbackQuote() {
  let index = Math.floor(Math.random() * FALLBACK_QUOTES.length);
  if (FALLBACK_QUOTES.length > 1 && index === lastFallbackIndex) {
    index = (index + 1) % FALLBACK_QUOTES.length;
  }
  lastFallbackIndex = index;
  return FALLBACK_QUOTES[index];
}

function renderQuote(quote, author) {
  elements.quoteText.textContent = `“${quote}”`;
  elements.quoteAuthor.textContent = author ? `— ${author}` : '';
}

async function fetchDailyQuote() {
  elements.quoteText.textContent = 'Loading...';
  elements.quoteAuthor.textContent = '';
  elements.quoteRefreshBtn.disabled = true;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);

  try {
    const response = await fetch(QUOTE_API_URL, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Quote request failed with status ${response.status}`);
    }

    const data = await response.json();
    if (!data || typeof data.quote !== 'string' || !data.quote.trim()) {
      throw new Error('Unexpected quote payload');
    }

    renderQuote(data.quote.trim(), typeof data.author === 'string' ? data.author.trim() : '');
  } catch (error) {
    console.warn('Using fallback quote:', error);
    const fallback = getRandomFallbackQuote();
    renderQuote(fallback.quote, fallback.author);
  } finally {
    clearTimeout(timeoutId);
    elements.quoteRefreshBtn.disabled = false;
  }
}

// Dialog light-dismiss fallback for browsers without <dialog closedby>
function enableDialogLightDismissFallback(dialog) {
  if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

  const isOutside = (event) => {
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (event) => {
    pressedOutside = isOutside(event);
  });
  dialog.addEventListener('pointerup', (event) => {
    if (pressedOutside && isOutside(event)) {
      dialog.close();
    }
  });
}

// Event handlers
function handleFormSubmit(event) {
  event.preventDefault();
  const { valid, name, message } = validateHabitName(elements.habitInput.value, habits);

  if (!valid) {
    setFormError(message);
    elements.habitInput.focus();
    return;
  }

  setFormError('');
  addHabit(name, getSelectedEmoji());
  elements.habitInput.value = '';
  elements.habitInput.focus();
}

function handleFilterClick(event) {
  const button = event.currentTarget;
  const nextFilter = button.dataset.filter;
  if (!nextFilter || nextFilter === currentFilter) return;

  currentFilter = nextFilter;
  renderHabits(habits);
}

function handleGridClick(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;

  const { action, id } = button.dataset;
  if (action === 'toggle') {
    toggleHabitToday(id);
  } else if (action === 'delete') {
    openDeleteConfirm(id);
  }
}

function handleDialogClose() {
  const choice = elements.deleteDialog.returnValue;
  elements.deleteDialog.returnValue = '';

  if (choice === 'confirm' && pendingDeleteId !== null) {
    deleteHabit(pendingDeleteId);
  }
  pendingDeleteId = null;
}

function init() {
  elements.todayDate.textContent = formatDisplayDate();

  elements.habitForm.addEventListener('submit', handleFormSubmit);
  elements.habitInput.addEventListener('input', () => {
    if (elements.habitError.textContent) {
      setFormError('');
    }
  });

  elements.filterButtons.forEach((button) => {
    button.addEventListener('click', handleFilterClick);
  });

  elements.habitsGrid.addEventListener('click', handleGridClick);
  elements.deleteDialog.addEventListener('close', handleDialogClose);
  enableDialogLightDismissFallback(elements.deleteDialog);
  elements.quoteRefreshBtn.addEventListener('click', fetchDailyQuote);

  habits = loadHabits();
  renderHabits(habits);
  fetchDailyQuote();
}

init();
