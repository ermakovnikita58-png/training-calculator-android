(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./quick-diary-core.js'));
  else root.ForgeReviewModel = factory(root.ForgeProductCore);
})(globalThis, function (M) {
  'use strict';

  const positive = n => Number.isFinite(n) && n > 0;
  const count = n => Number.isInteger(n) && n > 0;
  const weight = n => Number.isFinite(n) && n >= 0 ? n : null;
  const sum = (items, read) => items.reduce((total, item) => total + read(item), 0);
  const loaded = exercise => M.unitOf(exercise) === 'reps' && !['body','band'].includes(exercise.motion);
  const eligible = exercise => loaded(exercise) && (!exercise.motion || exercise.motion === 'dynamic');
  const comparable = (exercise, set) => set && set.type !== 'warmup' && set.done !== false &&
    M.exerciseMatches(exercise, set) && M.setValues(set, 'reps');

  // A heavier weight actually lifted, not an extrapolation from repetitions.
  // Compute once per review, never rescan history on each input event.
  function previousBest(active, history) {
    const best = active.exercises.map(() => 0);
    for (const workout of history || []) {
      if (!workout || (active.id && workout.id === active.id) || workout.date?.slice(0,10) > active.date?.slice(0,10)) continue;
      for (const set of workout.sets || []) {
        if (!(set?.weight > 0)) continue;
        active.exercises.forEach((exercise, index) => {
          if (set.weight > best[index] && eligible(exercise) && comparable(exercise, set)) best[index] = Number(set.weight);
        });
      }
    }
    return best;
  }

  function basisFor(exercise, plan, measured) {
    const basis = plan?.basis || exercise.basis || measured;
    const value = basis?.adjustedValue ?? basis?.value;
    if (!positive(value) || !['oneRM','estimatedOneRM','fiveRM','threeRM','hold','trainingMax'].includes(basis.type)) return null;
    if (basis.side && basis.side !== (exercise.side || 'both')) return null;
    if (basis.type === 'hold' ? M.unitOf(exercise) !== 'seconds' || !count(basis.seconds) : !eligible(exercise)) return null;
    return { type:basis.type, value, seconds:basis.seconds };
  }

  function result(exercise, plan, previous, measured) {
    const unit = M.unitOf(exercise);
    const sets = exercise.sets.filter(set => set.type !== 'warmup');
    const done = sets.filter(set => set.done);
    const plannedSets = count(plan?.sets) ? plan.sets : null;
    const target = count(plan?.[unit]) ? plan[unit] : null;
    const plannedWeight = weight(plan?.weight);
    const hasPlan = !!(plannedSets && target);
    const basis = basisFor(exercise, plan, measured);
    const intensity = set => basis && positive(set?.weight) && (basis.type !== 'hold' || basis.seconds === set.seconds)
      ? 100 * set.weight / basis.value : null;
    const percent = basis && positive(plan?.percent) && (basis.type !== 'hold' || basis.seconds === target)
      ? plan.percent : intensity(plan);
    const valid = done.every(set => count(set[unit]) && (plannedWeight <= 0 || weight(set.weight) !== null));
    // Each planned slot contributes up to one unit. Extra sets or more weight
    // cannot compensate for a missing slot. Never add seconds to repetitions.
    const credit = hasPlan && valid ? sum(sets.slice(0,plannedSets), set => !set.done ? 0 :
      Math.min(1,set[unit] / target) * (positive(plannedWeight) && !['body','band'].includes(exercise.motion)
        ? Math.min(1,set.weight / plannedWeight) : 1)) : null;
    const heaviest = eligible(exercise) ? done.reduce((max,set) => Math.max(max,weight(set.weight) || 0),0) : 0;
    const volume = loaded(exercise) && done.every(set => weight(set.weight) !== null && count(set.reps))
      ? sum(done, set => set.weight * set.reps) : null;
    return {
      name:exercise.name, side:exercise.side, unit, done:done.length, plannedSets,
      total:done.every(set => count(set[unit])) ? sum(done, set => set[unit]) : null,
      plannedTotal:hasPlan ? plannedSets * target : null,
      plannedWeight, weights:done.map(set => weight(set.weight)), basis, percent, intensities:done.map(intensity),
      credit, completion:credit === null ? null : 100 * credit / plannedSets,
      volume, plannedVolume:loaded(exercise) && hasPlan && positive(plannedWeight) ? plannedWeight * plannedSets * target : null,
      record:previous > 0 && heaviest > previous ? { previous, weight:heaviest } : null,
      target, upper:plan?.[unit === 'seconds' ? 'longest' : 'upper']
    };
  }

  function review(active, best = [], measured = []) {
    const byId = new Map((active.trainingCycle?.rows || []).map(p => [p.rowId,p]));
    const rows = active.exercises.map((exercise,i) => {
      const plan = active.trainingCycle ? byId.get(exercise.cycleRowId) : exercise.planned;
      if (plan?.rowId) byId.delete(plan.rowId);
      return result(exercise,plan,best[i],measured[i]);
    });
    // Preserve skipped prescribed exercises even if absent from an old draft.
    for (const plan of byId.values()) rows.push(result({...plan,sets:[]},plan));
    const planned = rows.filter(r => r.plannedSets);
    const plannedSets = sum(planned,r => r.plannedSets) || null;
    const completion = plannedSets && planned.every(r => r.credit !== null)
      ? 100 * sum(planned,r => r.credit) / plannedSets : null;
    function totals(unit) {
      const selected = rows.filter(r => r.unit === unit);
      const known = selected.filter(r => r.plannedSets);
      return !selected.length ? null : {
        actual:selected.every(r => r.total !== null) ? sum(selected,r => r.total) : null,
        planned:known.length && known.every(r => r.plannedTotal !== null) ? sum(known,r => r.plannedTotal) : null
      };
    }
    return {
      rows, completion, exercises:rows.filter(r => r.done > 0).length,
      sets:sum(rows,r => r.done), plannedSets, reps:totals('reps'), seconds:totals('seconds'),
      volume:sum(rows,r => r.volume || 0), plannedVolume:sum(rows,r => r.plannedVolume || 0) || null,
      hasExtras:rows.some(r => !r.plannedSets || r.done > r.plannedSets)
    };
  }

  return { review, previousBest };
});
