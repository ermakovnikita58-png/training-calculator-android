(() => {
  const key = 'forge_v2';
  const arraySections = [
    'plans', 'workouts', 'foods', 'weights', 'programs', 'customExercises', 'mealTemplates',
    'trainingCycles', 'n10Recipes', 'forgeCustomFoods', 'forgeFavorites', 'forgeRecent'
  ];
  const objectSection = value => value && typeof value === 'object' && !Array.isArray(value);
  let persisted;
  let recovery = false;

  // Local safety net only. It never forms part of a cloud upload or an export.
  // v11.8.1 kept just one edit, so read that slot without ever overwriting it.
  const historyKey = 'forge_cycle_history_v1';
  const previousKey = 'forge_cycle_before_edit_v2';
  let lastCycleJSON;
  function versions() {
    const raw = localStorage.getItem(historyKey);
    if (!raw) return [];
    const archive = JSON.parse(raw);
    if (archive?.version !== 1 || !Array.isArray(archive.entries)) throw Error('Не удалось открыть историю циклов');
    return archive.entries;
  }
  function cycleVersions() {
    const result = versions();
    try {
      const cycle = JSON.parse(localStorage.getItem(previousKey));
      if (cycle) result.push({ cycle, reason: 'До правки в прежней версии' });
    } catch { /* Leave an unreadable legacy slot intact for manual recovery. */ }
    return result.filter(entry => {
      try { return window.ForgeCycleModel.validCycle(entry?.cycle); } catch { return false; }
    });
  }
  function protectCycles(next) {
    if (!persisted || recovery || lastCycleJSON===next) return;
    const previous = JSON.parse(lastCycleJSON || '[]');
    if (!previous.length) return;
    const byId = new Map(JSON.parse(next).map(c => [c.id, c]));
    const changed = previous.flatMap((cycle, position) => {
      const updated = byId.get(cycle.id);
      if (updated && JSON.stringify(cycle) === JSON.stringify(updated)) return [];
      return [{ cycle, position, at: Date.now(), reason: updated ? 'До изменения' : 'До удаления или замены' }];
    });
    if (!changed.length) return;
    const past = versions().filter(e => !changed.some(x => JSON.stringify(x.cycle) === JSON.stringify(e.cycle)));
    // Keep at least the entire outgoing operation. Never drop one of the cycles
    // of a multi-plan restore just to meet the rolling archive's size budget.
    const archive = {version:1, entries: changed.concat(past.slice(0, Math.max(0, 10 - changed.length)))};
    for (;;) {
      const raw = JSON.stringify(archive);
      if (raw.length <= 420000 || archive.entries.length <= changed.length) {
        try { localStorage.setItem(historyKey, raw); return; }
        catch (err) {
          if (archive.entries.length <= changed.length || err.name !== 'QuotaExceededError') throw err;
        }
      }
      archive.entries.pop();
    }
  }

  function load(defaults) {
    const blank = structuredClone(defaults);
    try {
      if (persisted === undefined) persisted = localStorage.getItem(key);
      if (persisted === null) return blank;
      const data = JSON.parse(persisted);
      if (!objectSection(data) ||
          arraySections.some(section => data[section] !== undefined && !Array.isArray(data[section])) ||
          ['profile', 'goals'].some(section => data[section] != null && !objectSection(data[section])) ||
          (data.profile?.name != null && typeof data.profile.name !== 'string')) {
        throw Error('Дневник повреждён');
      }
      lastCycleJSON = JSON.stringify(data.trainingCycles || []);
      return { ...blank, ...data, profile: { ...blank.profile, ...data.profile }, goals: { ...blank.goals, ...data.goals } };
    } catch {
      recovery = true;
      return blank;
    }
  }

  function write(diary, replaceUnreadable = false) {
    if (recovery && !replaceUnreadable) {
      throw Error('Дневник требует восстановления. Экспортируй исходный JSON или загрузи проверенную копию.');
    }
    const serialized = JSON.stringify(diary);
    const currentCycles = JSON.stringify(diary.trainingCycles || []);
    protectCycles(currentCycles);
    localStorage.setItem(key, serialized);
    lastCycleJSON = currentCycles;
    persisted = serialized;
    const recovered = recovery;
    recovery = false;
    if (recovered) window.dispatchEvent(new Event('forge:diary-recovered'));
  }

  window.ForgeDiaryStorage = {
    load, write, cycleVersions,
    needsRecovery: () => recovery,
    hasSavedDiary: () => typeof persisted === 'string',
    unreadableBackup: () => recovery ? persisted : null
  };
})();
