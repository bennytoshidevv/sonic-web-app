// "Is this store open right now?" (decision Dec 10, 2026: staff sometimes forget to switch a store to Closed).
//
// A store is open now when BOTH are true:
//   1. staff switched it to Open (restaurants.open_status = 'open'), and
//   2. it is within its opening hours today (restaurant_hours, Philippine time). A store with no hours saved uses
//      Sonic's own service hours (SERVICE_HOURS).
// So the system CLOSES a store automatically outside its hours, but never opens one by itself: inside its hours it
// still follows the switch (a store that is really closed today stays closed).
//
// Customers get the result as the store's open_status, plus closed_reason ('closed' = switched off,
// 'outside_hours' = past its hours). Checkout checks the same rule. Staff keep seeing their switch plus open_now.
// Same rule in the frontend spec: isOpenNow() in frontend/src/mock/mock.js.

// Sonic's service hours (also shown on the welcome and login pages): for stores without their own hours.
export const SERVICE_HOURS = { open: '07:30', close: '20:30' }

// Tests set a fixed clock so they don't depend on the hour they run at (scripts/test.js sets SONIC_TEST_CLOCK,
// a test may change it with setTestClock). Never set in the real app.
let testClock = process.env.SONIC_TEST_CLOCK || null
export function setTestClock(isoDateTime) {
  testClock = isoDateTime
}

// The current Philippine day of the week (0 = Sunday) and time ('HH:MM:SS').
export function manilaClock(date = testClock ? new Date(testClock) : new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Manila', weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  )
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday)
  return { dow, time: `${parts.hour}:${parts.minute}:${parts.second}` }
}

// SQL true/false: is restaurant `r` (a table alias) open right now? The day and time are written into the SQL as
// literals: they come from manilaClock() (digits only, checked below), never from the browser.
// open_time = close_time means open all day; close_time before open_time means it closes after midnight
// (e.g. 6 PM – 2 AM: after midnight it is still open under yesterday's row).
export function openNowSql(r = 'r') {
  const { dow, time } = manilaClock()
  if (!/^\d{2}:\d{2}:\d{2}$/.test(time) || !(dow >= 0 && dow <= 6)) throw new Error('Bad clock')
  const yesterday = (dow + 6) % 7
  const now = `'${time}'::time`
  const within = (open, close) =>
    `(CASE WHEN ${open} = ${close} THEN true
           WHEN ${open} < ${close} THEN ${now} >= ${open} AND ${now} < ${close}
           ELSE ${now} >= ${open} END)`
  return `(${r}.open_status = 'open' AND CASE
      WHEN EXISTS (SELECT 1 FROM restaurant_hours oh WHERE oh.restaurant_id = ${r}.restaurant_id)
      THEN EXISTS (SELECT 1 FROM restaurant_hours oh
                    WHERE oh.restaurant_id = ${r}.restaurant_id
                      AND ((oh.day_of_week = ${dow} AND ${within('oh.open_time', 'oh.close_time')})
                        OR (oh.day_of_week = ${yesterday} AND oh.close_time < oh.open_time AND ${now} < oh.close_time)))
      ELSE ${now} >= '${SERVICE_HOURS.open}'::time AND ${now} < '${SERVICE_HOURS.close}'::time
    END)`
}

// What customers see: the switch combined with the hours. `row` has open_status (the switch) and open_now.
export function customerOpenStatus({ open_status, open_now }) {
  if (open_now) return { open_status: 'open', closed_reason: null }
  return { open_status: 'closed', closed_reason: open_status === 'open' ? 'outside_hours' : 'closed' }
}
