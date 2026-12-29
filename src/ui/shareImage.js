// Draws one team's picks as a PNG. No logos or photos.
const FONT = "'Barlow Semi Condensed', Barlow, sans-serif", BODY = 'Barlow, sans-serif';

export async function shareImage({ team, result, fantasy, asOf }) {
  await Promise.all([document.fonts.load(`600 40px ${FONT}`), document.fonts.load(`400 24px ${BODY}`), document.fonts.load(`600 24px ${BODY}`)]);
  const W = 1200, ROW = 62, TOP = 210, picks = fantasy ? result.picks.slice(0, 22) : result.picks, H = TOP + picks.length * ROW + 76, k = 2;
  const canvas = Object.assign(document.createElement('canvas'), { width: W * k, height: H * k }), c = canvas.getContext('2d');
  c.scale(k, k);
  const text = (s, x, y, font, color, align = 'left', max) => { c.font = font; c.fillStyle = color; c.textAlign = align; c.fillText(s, x, y, max); };
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H);
  c.fillStyle = team.colors.primary; c.fillRect(0, 0, W, 12);
  c.fillStyle = team.colors.secondary; c.fillRect(0, 12, W, 6);
  text(fantasy ? `NFL Fantasy Draft${result.picks.length > 22 ? `, first 22 of ${result.picks.length} picks` : ''}` : '2027 NFL Mock Draft', 60, 72, `400 26px ${BODY}`, '#55625c');
  text(team.name, 60, 134, `600 58px ${FONT}`, '#17211d', 'left', 760);
  text(result.grade, W - 60, 110, `600 76px ${FONT}`, '#17613f', 'right');
  text(`Score ${result.score} of 100`, W - 60, 146, `400 24px ${BODY}`, '#55625c', 'right');
  text('Pick', 118, TOP - 18, `400 20px ${BODY}`, '#55625c', 'right'); text('Player', 150, TOP - 18, `400 20px ${BODY}`, '#55625c'); text('Grade', W - 60, TOP - 18, `400 20px ${BODY}`, '#55625c', 'right');
  picks.forEach((x, i) => {
    const y = TOP + i * ROW;
    c.fillStyle = '#d5dbd8'; c.fillRect(60, y, W - 120, 1);
    text(x.s.overall, 118, y + 41, `600 32px ${FONT}`, '#17211d', 'right');
    text(x.p.name, 150, y + 40, `600 28px ${BODY}`, '#17211d', 'left', 420);
    text(`${x.p.position}, ${x.p.school}`, 590, y + 40, `400 25px ${BODY}`, '#55625c', 'left', 440);
    text(x.grade, W - 60, y + 41, `600 32px ${FONT}`, '#17613f', 'right');
  });
  text(`${fantasy ? 'Player data and ratings' : 'Projected order and prospect data'} as of ${asOf}`, 60, H - 28, `400 20px ${BODY}`, '#55625c');
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('The image could not be made'))), 'image/png'));
}
