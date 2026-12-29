export const record = ({ w, l, t }) => (t ? `${w}-${l}-${t}` : `${w}-${l}`);
export const pct3 = (x) => x.toFixed(3).replace(/^0/, '');
export const date = (iso) => (iso
  ? new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  : 'Date not available');
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const feet = (inches) => (inches ? `${Math.floor(inches / 12)}'${+(inches % 12).toFixed(2)}"` : null);
export const CLASS = { SR: 'Senior', RSR: 'Redshirt senior', JR: 'Junior', RJR: 'Redshirt junior', RSO: 'Redshirt sophomore' };
export const roundText = (r) => (r == null ? '–' : r === 'UDFA' ? 'Undrafted' : `Round ${r}`);
export const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
