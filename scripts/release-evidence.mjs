// Keep evidence validation independent of Git, files, credentials and live services.
export const REQUIRED_CI_CHECKS = ['check', 'node-selfhost'];
export function successfulCandidateChecks(pages, sha) {
  if (
    !Array.isArray(pages) ||
    !pages.length ||
    !pages.every((page) => Array.isArray(page?.check_runs))
  )
    return false;
  const checks = pages.flatMap((page) => page.check_runs);
  return REQUIRED_CI_CHECKS.every((name) => {
    const matching = checks.filter(
      (check) => check?.name === name && check.app?.slug === 'github-actions',
    );
    return (
      matching.length > 0 &&
      matching.every(
        (check) =>
          check.head_sha === sha && check.status === 'completed' && check.conclusion === 'success',
      )
    );
  });
}

export function isValidSmokeReport(report, { target, sha, now }) {
  if (
    !report ||
    typeof report !== 'object' ||
    Array.isArray(report) ||
    report.target !== target ||
    report.sha !== sha ||
    report.passed !== true ||
    report.requireComplete !== true ||
    typeof report.checkedAt !== 'string' ||
    !Number.isFinite(now)
  )
    return false;

  const checkedAt = Date.parse(report.checkedAt);
  // smoke-auth emits toISOString(): reject ambiguous dates and normalized invalid days.
  if (!Number.isFinite(checkedAt) || new Date(checkedAt).toISOString() !== report.checkedAt)
    return false;

  const age = now - checkedAt;
  return age >= 0 && age <= 24 * 60 * 60 * 1000;
}
