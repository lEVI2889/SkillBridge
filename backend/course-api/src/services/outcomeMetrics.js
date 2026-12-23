function splitTrackRevenue(amountBdt, snapshots) {
  const totalCents = Math.round((Number(amountBdt) + Number.EPSILON) * 100);
  const items = (snapshots || []).map((item) => ({
    course: String(item.course),
    weight: Math.max(0, Math.round((Number(item.price || 0) + Number.EPSILON) * 100)),
  }));
  const weightTotal = items.reduce((sum, item) => sum + item.weight, 0);
  if (!weightTotal || totalCents <= 0) return items.map(({ course }) => ({ course, amount: 0 }));

  const allocations = items.map((item) => {
    const exact = (totalCents * item.weight) / weightTotal;
    return {
      course: item.course,
      cents: Math.floor(exact),
      remainder: exact - Math.floor(exact),
    };
  });
  let remainderCents = totalCents - allocations.reduce((sum, item) => sum + item.cents, 0);
  const remainderOrder = [...allocations].sort((a, b) => b.remainder - a.remainder);
  for (let index = 0; remainderCents > 0; index += 1, remainderCents -= 1) {
    remainderOrder[index % remainderOrder.length].cents += 1;
  }
  return allocations.map(({ course, cents }) => ({ course, amount: cents / 100 }));
}

function calculateCompletionRate(enrollments) {
  const included = (enrollments || []).filter((item) =>
    ['active', 'completed'].includes(item.status)
  );
  if (!included.length) return null;
  const completed = included.filter((item) => item.status === 'completed').length;
  return Math.round((completed / included.length) * 1000) / 10;
}

function getReadinessLabel(score, beginnerThreshold = 40, almostThreshold = 80) {
  return score >= almostThreshold
    ? 'Job-ready'
    : score >= beginnerThreshold
      ? 'Almost there'
      : 'Beginner-ready';
}

function suggestedSkillKeys(skills = []) {
  return new Set(
    skills.flatMap((skill) =>
      [skill.skillId, skill._id, skill.slug, skill.name]
        .filter(Boolean)
        .map((value) => String(value).trim().toLowerCase())
    )
  );
}

function calculateConversionAttribution({ scans = [], enrollments = [], courseSkills = [], windowDays = 30 }) {
  const keys = suggestedSkillKeys(courseSkills);
  const exposedLearners = new Set();
  const convertedLearners = new Set();
  const exposedScanIds = new Set();
  const convertedScanIds = new Set();
  const enrollmentsByLearner = new Map();

  for (const enrollment of enrollments) {
    if (['refunded', 'cancelled'].includes(enrollment.status)) continue;
    const learnerId = String(enrollment.learner);
    if (!enrollmentsByLearner.has(learnerId)) enrollmentsByLearner.set(learnerId, []);
    enrollmentsByLearner.get(learnerId).push(enrollment);
  }
  for (const scan of scans) {
    const learnerId = String(scan.userId);
    const matches = (scan.suggestedSkills || []).some((suggestion) =>
      [...suggestedSkillKeys([suggestion])].some((key) => keys.has(key))
    );
    if (!matches) continue;
    const scanId = String(scan._id);
    exposedScanIds.add(scanId);
    exposedLearners.add(learnerId);
    const scanDate = new Date(scan.createdAt);
    const end = new Date(scanDate.getTime() + windowDays * 86400000);
    const converted = (enrollmentsByLearner.get(learnerId) || []).some((enrollment) => {
      const enrolledAt = new Date(enrollment.enrolledAt);
      return enrolledAt >= scanDate && enrolledAt <= end;
    });
    if (converted) {
      convertedScanIds.add(scanId);
      convertedLearners.add(learnerId);
    }
  }

  return {
    exposedLearners: exposedLearners.size,
    convertedLearners: convertedLearners.size,
    exposedScans: exposedScanIds.size,
    convertedScans: convertedScanIds.size,
    exposedScanIds: [...exposedScanIds],
    convertedScanIds: [...convertedScanIds],
    conversion: exposedScanIds.size
      ? Math.round((convertedScanIds.size / exposedScanIds.size) * 1000) / 10
      : null,
  };
}

module.exports = {
  splitTrackRevenue,
  calculateCompletionRate,
  calculateConversionAttribution,
  getReadinessLabel,
};
