function parseAirportTime(timeStr, timeZone) {
  if (!timeStr) return null;
  const str = String(timeStr).trim();
  
  // Check if string has explicit non-zero offset (e.g. -04:00, +03:00, +0530)
  const hasNonZeroOffset = /[+-](?:0[1-9]|1[0-4]):?[0-5]\d$/.test(str) && !/[+-]00:?00$/.test(str);
  if (hasNonZeroOffset) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) return d;
  }

  // Extract naive YYYY-MM-DDTHH:mm:ss
  const match = str.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)/);
  if (!match) {
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
  }

  const datePart = match[1];
  let timePart = match[2];
  if (timePart.length === 5) timePart += ':00';

  if (!timeZone) {
    const d = new Date(`${datePart}T${timePart}Z`);
    return isNaN(d.getTime()) ? null : d;
  }

  const targetUtc = new Date(`${datePart}T${timePart}Z`);
  if (isNaN(targetUtc.getTime())) return null;

  let guess = new Date(targetUtc.getTime());
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23'
  });

  for (let i = 0; i < 3; i++) {
    const parts = {};
    formatter.formatToParts(guess).forEach(p => { parts[p.type] = p.value; });
    const formattedStr = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`;
    const formattedAsUtc = new Date(formattedStr);
    const diff = targetUtc.getTime() - formattedAsUtc.getTime();
    if (diff === 0) break;
    guess = new Date(guess.getTime() + diff);
  }
  return guess;
}

// Tests:
console.log('1. Naive local string JFK 14:00 =>', parseAirportTime('2026-06-15T14:00:00', 'America/New_York').toISOString());
console.log('2. AviationStack +00:00 JFK 14:00 =>', parseAirportTime('2026-06-15T14:00:00+00:00', 'America/New_York').toISOString());
console.log('3. Explicit offset JFK -04:00 14:00 =>', parseAirportTime('2026-06-15T14:00:00-04:00', 'America/New_York').toISOString());
console.log('4. Naive local string DXB 14:00 =>', parseAirportTime('2026-06-15T14:00:00', 'Asia/Dubai').toISOString());
console.log('5. AviationStack +00:00 DXB 14:00 =>', parseAirportTime('2026-06-15T14:00:00+00:00', 'Asia/Dubai').toISOString());
