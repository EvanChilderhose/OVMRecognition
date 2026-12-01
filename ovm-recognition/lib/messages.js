// Every text the app sends is listed here with its default wording.
// The wording can be edited (or a text switched off) from the dashboard's
// Texts tab — those edits are stored in the message_templates table and take
// priority over the defaults below.
//
// Placeholders in {curly_braces} are filled in when the text is sent.
// Texts to a known employee get their profile link added at the end
// (the "profile_footer" text).

const pool = require('../db/pool');
const { sendSMS } = require('./ghl');
const { profileUrl, ensureProfileToken, appUrl } = require('./profile');
const { normalizePhone } = require('./phone');
const { contactCardUrl, CONTACT_NAME, updatesCardUrl, updatesNumber } = require('./contactCard');

// Shown in the dashboard in this order. `sample` fills the placeholders for
// previews and test texts. `toEmployee: false` texts don't get the profile link.
const TEXTS = [
  { key: 'welcome', group: 'Welcome', label: 'Welcome to the program', defaultEnabled: false,
    when: 'Automatically when you add an employee with a phone number (while this is switched on), or when you click Send welcome text. Starts switched off so nobody is texted while you set up. Switch it on at launch.',
    body: 'Welcome to the Ottawa Valley Meats Employee Recognition program, {first_name}! You earn points for great attendance, your birthday, work anniversaries, shift milestones and going above and beyond. Save your points for rewards like OVM gear, meat and days off. Your profile shows your points, the rewards and how to earn more.\n\n{save_link}',
    sample: { save_link: 'If you want to save your profile as an app on your phone, tap here: https://ovmrecognition.onrender.com/me/abc123#save No need to, though. All notifications and updates will be texted to you.' } },

  { key: 'contact_card', group: 'Welcome', label: 'Save our number (contact card)', toEmployee: false,
    when: 'Sent as its own text right after the welcome text, and whenever an employee texts CONTACT (or SAVE). Needs TEXTING_NUMBER set in Render.',
    body: '📇 Tap here to save this number in your contacts as OVM REWARDS 🥩: {contact_url}',
    sample: { contact_url: 'https://ovmrecognition.onrender.com/contact.vcf' } },

  { key: 'award_approved', group: 'Awards', label: 'Award approved',
    when: 'When you approve an award in Pending Approvals (monthly awards, birthdays, anniversaries, nominations, milestones).',
    body: 'Congrats {first_name}! You earned {points} points for {reason}. You now have {balance} points.',
    sample: { points: 50, reason: 'Perfect Monthly Attendance', balance: 300 } },
  { key: 'employee_of_the_month', group: 'Awards', label: 'Employee of the Month',
    when: 'When you choose an Employee of the Month who is in the rewards program.',
    body: 'Congrats {first_name}! You\'re Ottawa Valley Meats\' Employee of the Month for {month}! You earned {points} points.',
    sample: { month: 'October 2026', points: 100, balance: 350 } },

  { key: 'reward_unlocked', group: 'Rewards', label: 'New reward reached',
    when: 'Sent right after the award text when their new balance reaches the cost of a reward they couldn\'t afford before (once per award, only for active rewards).',
    body: 'Reminder: you can redeem your points for rewards anytime by texting REDEEM or visiting your profile. View "Rewards" under your profile to see the rewards you are now eligible for.',
    sample: {} },
  { key: 'redeem_requested', group: 'Rewards', label: 'Reward requested',
    when: 'Right after an employee requests a reward by text (REDEEM …).',
    body: 'Requested {reward} for {cost} points. It\'s waiting on a manager, and we\'ll text you once it\'s approved.',
    sample: { reward: 'OVM Flannel', cost: 200, balance: 100 } },
  { key: 'redemption_approved', group: 'Rewards', label: 'Reward approved',
    when: 'When you approve a reward request.',
    body: 'Your {reward} request has been approved! Reach out to your manager to arrange it.',
    sample: { reward: 'OVM Flannel' } },
  { key: 'redemption_denied', group: 'Rewards', label: 'Reward declined',
    when: 'When you deny a reward request. Their points are returned automatically.',
    body: 'Your {reward} request wasn\'t approved this time, so your {points} points are back in your balance. Questions? Ask your manager.',
    sample: { reward: 'OVM Flannel', points: 200, balance: 300 } },

  { key: 'balance', group: 'Replies to employee texts', label: 'Points balance',
    when: 'When an employee texts POINTS or BALANCE.',
    body: 'Hi {first_name}, you have {balance} points available ({lifetime} earned all-time).',
    sample: { balance: 300, lifetime: 450 } },
  { key: 'help', group: 'Replies to employee texts', label: 'Help',
    when: 'When an employee texts anything the app doesn\'t recognize.',
    body: 'Hi {first_name}! Text POINTS to check your balance, REDEEM followed by a reward name (e.g. "REDEEM $100 Meat"), or CONTACT to save our number.',
    sample: {} },
  { key: 'redeem_how', group: 'Replies to employee texts', label: 'How to redeem',
    when: 'When an employee texts REDEEM without a reward name.',
    body: 'To redeem, text REDEEM followed by the reward name, e.g. "REDEEM OVM Flannel".',
    sample: {} },
  { key: 'redeem_not_found', group: 'Replies to employee texts', label: 'Reward not found',
    when: 'When an employee texts REDEEM with a reward name that doesn\'t match.',
    body: 'We couldn\'t find a reward called "{reward}". Check the reward names on your profile.',
    sample: { reward: 'Flannel shirt' } },
  { key: 'redeem_not_enough', group: 'Replies to employee texts', label: 'Not enough points',
    when: 'When an employee texts REDEEM for a reward they can\'t afford yet.',
    body: '{reward} costs {cost} points and you currently have {balance}. Keep it up!',
    sample: { reward: '$100 Meat', cost: 500, balance: 300 } },
  { key: 'unknown_number', group: 'Replies to employee texts', label: 'Unknown number', toEmployee: false,
    when: 'When someone texts in from a number that isn\'t an employee\'s.',
    body: 'We couldn\'t match this number to an employee record. Please contact your manager.',
    sample: {} },

  { key: 'manager_invite', group: 'Managers', label: 'Manager invite', toEmployee: false,
    when: 'When you click Send invite on the Managers tab. The "save our number" contact card follows as its own text.',
    body: 'Hi {first_name}! You\'ve been added as a manager in the Ottawa Valley Meats Employee Recognition program, so you can nominate your team for awards like Safety Champ and Above + Beyond.\n\nTo nominate someone, just text this number, e.g.:\nNOMINATE Kenny for Above + Beyond for cleaning up the warehouse\n\nOr use your manager page: {manager_link}\n(Tip: save it to your home screen and it opens like an app.)',
    sample: { first_name: 'Sam', manager_link: 'https://ovmrecognition.onrender.com/n/abc123' } },
  { key: 'supervisor_invite', group: 'Managers', label: 'Supervisor invite', toEmployee: false,
    when: 'When you click Send invite for a supervisor who is an employee (Managers tab). The "save our number" contact card follows.',
    body: 'Hi {first_name}! You\'re now a supervisor in the Ottawa Valley Meats Employee Recognition program, so you can nominate your teammates for awards like Safety Champ and Above + Beyond.\n\nTo nominate someone, just text this number, e.g.:\nNOMINATE Kenny for Above + Beyond for cleaning up the warehouse\n\nOr use your nominating page: {manager_link}\n\nWe\'ll send you a quick reminder every Friday.',
    sample: { first_name: 'Karlyn', manager_link: 'https://ovmrecognition.onrender.com/n/abc123' } },
  { key: 'supervisor_weekly', group: 'Managers', label: 'Friday supervisor reminder', toEmployee: false,
    when: 'Every Friday at 10 AM, to everyone marked Supervisor (employees and managers).',
    body: 'Happy Friday, {first_name}! Who on the team deserves recognition this week? Text NOMINATE and their name, e.g. "NOMINATE Kenny for Above + Beyond for cleaning up the warehouse", or use your page: {manager_link}',
    sample: { first_name: 'Karlyn', manager_link: 'https://ovmrecognition.onrender.com/n/abc123' } },
  { key: 'supervisor_followup', group: 'Managers', label: 'Friday 5 PM follow-up', toEmployee: false,
    when: 'Fridays at 5 PM, to supervisors who haven\'t nominated anyone this week (since Monday).',
    body: 'Hi {first_name}, quick reminder: there\'s still time to recognize someone this week. Text NOMINATE and their name, or use your page: {manager_link}',
    sample: { first_name: 'Karlyn', manager_link: 'https://ovmrecognition.onrender.com/n/abc123' } },
  { key: 'manager_help', group: 'Managers', label: 'Manager help', toEmployee: false,
    when: 'When a manager texts something the app doesn\'t recognize.',
    body: 'Hi {first_name}! To nominate someone, text NOMINATE and their name, e.g. "NOMINATE Kenny for Above + Beyond for cleaning up the warehouse". Or use your nominating page: {manager_link}',
    sample: { first_name: 'Sam', manager_link: 'https://ovmrecognition.onrender.com/n/abc123' } },
  { key: 'nominate_who', group: 'Managers', label: 'NOMINATE: who?', toEmployee: false,
    when: 'When a manager texts just NOMINATE.',
    body: 'Sure! Who would you like to nominate? Reply with their name. (Text CANCEL to stop.)',
    sample: {} },
  { key: 'nominate_self', group: 'Managers', label: 'NOMINATE: can\'t nominate yourself', toEmployee: false,
    when: 'When a supervisor who is an employee tries to nominate themselves.',
    body: 'You can\'t nominate yourself, {first_name}, but we hope someone nominates you! Reply with a teammate\'s name, or text CANCEL.',
    sample: { first_name: 'Karlyn' } },
  { key: 'nominate_pick', group: 'Managers', label: 'NOMINATE: more than one match', toEmployee: false,
    when: 'When the name a manager texts matches more than one employee.',
    body: 'Which one? Reply with the number:\n{choices}',
    sample: { choices: '1. Sam Brown\n2. Sam Martin' } },
  { key: 'nominate_no_match', group: 'Managers', label: 'NOMINATE: name not found', toEmployee: false,
    when: 'When the name a manager texts doesn\'t match an employee in the program.',
    body: 'We couldn\'t find "{name}" in the rewards program. Reply with their first and last name, or text CANCEL.',
    sample: { name: 'Jon' } },
  { key: 'nominate_award', group: 'Managers', label: 'NOMINATE: which award?', toEmployee: false,
    when: 'When a manager texts a name without an award (e.g. "NOMINATE Kenny").',
    body: 'Sure! What award is {employee_first} being nominated for? Reply with the number. Want to add a reason? Put it after the number, e.g. "2 for cleaning up the warehouse".\n\n{awards}',
    sample: { employee_first: 'Kenny', awards: '1. Safety Champ (50 pts)\n2. Above + Beyond (50 pts)\n3. Custom (you choose the points)' } },
  { key: 'nominate_points', group: 'Managers', label: 'NOMINATE: custom amount, how many points?', toEmployee: false,
    when: 'When a manager picks Custom without saying how many points.',
    body: 'How many points should {employee_first} get? Reply with a number (up to {max}).\n\nPoints are worth 20 cents each:\n25 pts = $5\n50 pts = $10\n100 pts = $20\n250 pts = $50',
    sample: { employee_first: 'Kenny', max: '1,000', max_cash: '$200' } },
  { key: 'nominate_custom_reason', group: 'Managers', label: 'NOMINATE: custom amount, what for?', toEmployee: false,
    when: 'When a manager gives a custom amount without a reason (custom amounts need one).',
    body: 'Got it, {points} points ({cash} value). What\'s it for? Reply with a short reason. It\'s what {employee_first} will see in their text.',
    sample: { employee_first: 'Kenny', points: 75, cash: '$15' } },
  { key: 'nominate_done', group: 'Managers', label: 'Nomination submitted', toEmployee: false,
    when: 'When a manager\'s nomination by text goes through.',
    body: 'Your nomination has been submitted: {employee} for {award} ({points} pts). Thanks, {first_name}!',
    sample: { first_name: 'Sam', employee: 'Kenny Smith', award: 'Above + Beyond', points: 50 } },
  { key: 'nominate_cancelled', group: 'Managers', label: 'Nomination cancelled', toEmployee: false,
    when: 'When a manager texts CANCEL partway through.',
    body: 'No problem, that nomination is cancelled.',
    sample: {} },

  { key: 'updates_intro', group: 'OVM Updates', label: 'First update: save this number', toEmployee: false, from: 'updates',
    when: 'Added to the top of the first OVM Updates text each employee gets, so they save the new number. Needs UPDATES_NUMBER set in Render.',
    body: '📣 This is OVM Updates, Ottawa Valley Meats\' new number for team news. Tap to save it in your contacts as OVM Updates 📣:\n{updates_contact_url}',
    sample: { updates_contact_url: 'https://ovmrecognition.onrender.com/updates.vcf' } },

  { key: 'profile_footer', group: 'Added to every employee text', label: 'Profile link line', footer: true,
    when: 'Added to the end of every text sent to an employee.',
    body: 'View your awards profile: {profile_link}',
    sample: { profile_link: 'https://ovm-recognition.onrender.com/me/abc123' } },

  { key: 'admin_redemption_request', group: 'To you (the manager)', label: 'Reward request alert', toEmployee: false,
    when: 'Texted to ADMIN_PHONE each time an employee requests a reward (by text or from their profile).',
    body: 'Reward request: {employee} wants {reward} ({cost} points). Approve or deny in Pending Approvals: {dashboard_link}',
    sample: { employee: 'Karlyn Babcock', reward: 'OVM Flannel', cost: 200, dashboard_link: 'https://ovm-recognition.onrender.com' } },
  { key: 'admin_nomination', group: 'To you (the manager)', label: 'New nomination alert', toEmployee: false,
    when: 'Texted to ADMIN_PHONE each time a manager nominates someone (from their page or by text).',
    body: 'New nomination: {manager} nominated {employee} for {award} ({points} pts). Reason: {note}. Approve in Pending Approvals: {dashboard_link}',
    sample: { manager: 'Sam Brown', employee: 'Karlyn Babcock', award: 'Safety Champ', points: 50, note: 'Cleaned up a spill right away and put out cones.', dashboard_link: 'https://ovmrecognition.onrender.com' } },
  { key: 'admin_awards_waiting', group: 'To you (the manager)', label: 'Awards waiting alert', toEmployee: false,
    when: 'Texted to ADMIN_PHONE at 7 AM when a birthday or work anniversary award is waiting for your approval (one text listing them all).',
    body: 'Awards waiting for your approval: {awards}. Approve in Pending Approvals: {dashboard_link}',
    sample: { awards: 'Karlyn Babcock, Birthday (100 pts)', dashboard_link: 'https://ovm-recognition.onrender.com' } },
  { key: 'admin_eotm_reminder', group: 'To you (the manager)', label: 'Employee of the Month heads-up', toEmployee: false,
    when: 'Texted to ADMIN_PHONE at 9 AM on the last Tuesday of each month.',
    body: 'Reminder: it\'s time to pick {month}\'s Employee of the Month. Once you\'ve decided, choose the winner in the dashboard: {dashboard_link}',
    sample: { month: 'November 2026', dashboard_link: 'https://ovm-recognition.onrender.com' } },
  { key: 'admin_month_end', group: 'To you (the manager)', label: 'Month-end reminder', toEmployee: false,
    when: 'Texted to ADMIN_PHONE at 10 AM on the 1st of each month, for the month that just ended.',
    body: '{month} is done! Time to pick {month}\'s Employee of the Month and run the monthly awards: {dashboard_link}',
    sample: { month: 'October 2026', dashboard_link: 'https://ovm-recognition.onrender.com' } },
  { key: 'admin_update_reply', group: 'To you (the manager)', label: 'OVM Updates reply', toEmployee: false, from: 'updates',
    when: 'Texted to ADMIN_PHONE (from the OVM Updates number) each time someone replies to an OVM Updates text.',
    body: '💬 {name} replied to OVM Updates:\n"{message}"',
    sample: { name: 'Karlyn Babcock', message: 'Sounds good, see you Friday!' } }
];

const BY_KEY = Object.fromEntries(TEXTS.map(t => [t.key, t]));
const placeholdersOf = body => [...new Set((body.match(/\{(\w+)\}/g) || []).map(m => m.slice(1, -1)))];

// The wording and on/off state in use for a text (dashboard edit, or the default)
async function getTemplate(key) {
  const def = BY_KEY[key];
  if (!def) throw new Error(`Unknown message template "${key}"`);
  const row = (await pool.query('SELECT body, enabled FROM message_templates WHERE key = $1', [key])).rows[0];
  return { body: (row && row.body) || def.body, enabled: row ? row.enabled !== false : def.defaultEnabled !== false };
}

function fill(template, vars) {
  return template.replace(/\{(\w+)\}/g, (match, key) => (vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : match));
}

// Builds the final text. Pass the employee (when known) so {first_name},
// {balance} and the profile link can be filled in.
function render(body, vars = {}, employee = null, footer = null) {
  const all = { ...vars };
  if (employee) {
    all.first_name = all.first_name || employee.name.split(' ')[0];
    if (all.balance === undefined) all.balance = employee.current_points;
    if (all.lifetime === undefined) all.lifetime = employee.lifetime_points;
  }
  const link = profileUrl(employee);
  // {save_link}: the sentence offering to save their profile to their phone, with the link
  // (opens the "save to your phone" steps)
  if (link && all.save_link === undefined) {
    all.save_link = `If you want to save your profile as an app on your phone, tap here: ${link}#save No need to, though. All notifications and updates will be texted to you.`;
  }
  // {contact_link} / {contact_url}: the "save our number" contact card (empty if TEXTING_NUMBER isn't set)
  const card = contactCardUrl();
  if (all.contact_url === undefined) all.contact_url = card || '';
  if (all.contact_link === undefined) all.contact_link = card ? `📇 Save our number in your contacts as ${CONTACT_NAME}: ${card}` : '';
  // {updates_contact_url}: the OVM Updates contact card (empty if UPDATES_NUMBER isn't set)
  if (all.updates_contact_url === undefined) all.updates_contact_url = updatesCardUrl() || '';
  let text = fill(body, all).replace(/\n{3,}/g, '\n\n').trim();
  if (link && footer) text += '\n\n' + fill(footer, { profile_link: link });
  return text;
}

// Sends a text and records it in sms_log. Never throws — a failed text
// shouldn't undo an approval or a redemption. Switched-off texts are skipped
// unless options.force is set (e.g. a manager clicking "Send welcome text").
// Returns the text that was sent, or null if nothing was sent.
// target: { employee } for a known employee, or { phone, name, contactId } otherwise.
// Texts marked `from: 'updates'` go out from the OVM Updates number.
async function sendTemplate(key, vars, target, options = {}) {
  const phone = target.employee ? target.employee.phone : target.phone;
  if (!phone || !process.env.GHL_API_KEY) return null;
  let employee = target.employee || null;
  let message = null;
  const line = BY_KEY[key].from === 'updates' ? 'updates' : 'rewards';
  try {
    const template = await getTemplate(key);
    if (!template.enabled && !options.force) return null;
    if (line === 'updates' && !updatesNumber()) return null;
    let footer = null;
    if (employee && BY_KEY[key].toEmployee !== false) {
      employee = await ensureProfileToken(employee); // first text creates their profile link
      const f = await getTemplate('profile_footer');
      if (f.enabled) footer = f.body;
    }
    message = render(template.body, vars, employee, footer);
    await sendSMS({ contactId: target.contactId, phone, name: employee ? employee.name : target.name, message,
      fromNumber: line === 'updates' ? updatesNumber() : undefined });
    await pool.query(
      `INSERT INTO sms_log (employee_id, direction, phone, body, line) VALUES ($1, 'outbound', $2, $3, $4)`,
      [employee ? employee.id : null, phone, message, line]
    );
  } catch (err) {
    console.error(`Failed to send "${key}" text:`, err.message);
    return null;
  }
  return message;
}

// The program manager's number(s) from ADMIN_PHONE (commas allow more than one)
function adminPhones() {
  return String(process.env.ADMIN_PHONE || '').split(',').map(p => normalizePhone(p)).filter(Boolean);
}

// Texts the manager. {dashboard_link} is filled in automatically.
async function notifyManager(key, vars = {}) {
  for (const phone of adminPhones()) {
    await sendTemplate(key, { dashboard_link: appUrl() || 'the dashboard', ...vars }, { phone, name: 'OVM Manager' });
  }
}

module.exports = { adminPhones, notifyManager, TEXTS, BY_KEY, getTemplate, render, sendTemplate, placeholdersOf, fill };
