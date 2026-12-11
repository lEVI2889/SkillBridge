export function formatBangladeshSalaryRange(bdSalary) {
  if (
    !bdSalary ||
    !bdSalary.sampleCount ||
    bdSalary.avgMin === null ||
    bdSalary.avgMin === undefined ||
    bdSalary.avgMax === null ||
    bdSalary.avgMax === undefined
  ) {
    return 'No Bangladesh BDT salary data yet';
  }

  const formatter = new Intl.NumberFormat('en-BD');
  const minStr = formatter.format(Math.round(Number(bdSalary.avgMin)));
  const maxStr = formatter.format(Math.round(Number(bdSalary.avgMax)));

  if (minStr === maxStr) {
    return `BDT ${minStr} / mo`;
  }
  return `BDT ${minStr} – ${maxStr} / mo`;
}

export function formatUnlockHeadline(skillName, unlockedJobCount) {
  const count = Number.isFinite(Number(unlockedJobCount)) ? Math.max(0, Number(unlockedJobCount)) : 0;
  return `Learn ${skillName} to unlock ${count} more ${count === 1 ? 'job' : 'jobs'}`;
}

export function splitLearningGoals(goals) {
  const learning = [];
  const learned = [];

  for (const goal of goals || []) {
    if (!goal) continue;
    if (goal.status === 'learned') {
      learned.push(goal);
    } else {
      learning.push(goal);
    }
  }

  return { learning, learned };
}
