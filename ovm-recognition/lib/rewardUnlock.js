// "You can redeem" reminder: when points are added and an employee's balance
// passes the cost of a reward they couldn't afford before, they get one extra
// text (the 'reward_unlocked' template) pointing them to REDEEM and their
// profile's Rewards list. Only rewards marked active count.

const pool = require('../db/pool');
const { sendTemplate } = require('./messages');

// employee: the employee row AFTER the points were added; points: how many were added
async function textIfRewardUnlocked(employee, points) {
  if (!employee || !(points > 0)) return null;
  const after = Number(employee.current_points) || 0;
  const before = after - points;
  const crossed = (await pool.query(
    'SELECT 1 FROM rewards WHERE active = true AND point_cost > $1 AND point_cost <= $2 LIMIT 1',
    [before, after]
  )).rows.length;
  if (!crossed) return null;
  return sendTemplate('reward_unlocked', {}, { employee });
}

module.exports = { textIfRewardUnlocked };
