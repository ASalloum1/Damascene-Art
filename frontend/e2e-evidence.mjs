export const finalOutput = '.e2e/final';

// e2e dist/report/build.js stores serial steps on the group member. Final
// checks run with zero retries, so there must be exactly one passing attempt.
export function passingAttempt(run, result) {
  const group = result.serialGroupId
    ? run.serialGroups.find(entry => entry.id === result.serialGroupId)
    : result;
  if (group.attempts.length !== 1 || group.attempts[0].status !== 'passed') return;
  const attempt = group.attempts[0];
  if (!result.serialGroupId) return attempt;
  return attempt.members.find(member => member.testId === result.testId && member.status === 'passed');
}
