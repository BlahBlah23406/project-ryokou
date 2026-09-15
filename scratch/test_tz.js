function parseLocalInTz(localStr, timeZone) {
  if (!localStr) return null;
  const match = String(localStr).match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)/);
  if (!match) return new Date(localStr);
  const datePart = match[1];
  let timePart = match[2];
  if (timePart.length === 5) timePart += ':00';
  
  const targetUtc = new Date(`${datePart}T${timePart}Z`);
  if (isNaN(targetUtc.getTime())) return new Date(localStr);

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

console.log('JFK (America/New_York UTC-4): 14:00 local =>', parseLocalInTz('2026-06-15T14:00:00', 'America/New_York').toISOString());
console.log('DXB (Asia/Dubai UTC+4): 14:00 local =>', parseLocalInTz('2026-06-15T14:00:00', 'Asia/Dubai').toISOString());
console.log('SFO (America/Los_Angeles UTC-7): 14:00 local =>', parseLocalInTz('2026-06-15T14:00:00', 'America/Los_Angeles').toISOString());
