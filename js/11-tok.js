// Tok: the robot guide and its speech bubble.
// ===================== Tok =====================
const TK = $('tok').getContext('2d'); let tokMood = 'ok';
function drawTok(t) {
  TK.clearRect(0, 0, 16, 16);
  const body = tokMood === 'bad' ? '#ff9f43' : tokMood === 'happy' ? '#5df27a' : '#4fd1ff';
  const r = (x, y, w, h, c) => { TK.fillStyle = c; TK.fillRect(x, y, w, h); };
  r(7, 0, 2, 2, '#ffd23f'); r(7, 2, 1, 2, '#8f96c9'); r(2, 4, 12, 9, '#1b1b35'); r(3, 5, 10, 7, body);
  const blink = (t % 3000) < 150;
  r(5, 7, 2, blink ? 1 : 2, '#1b1b35'); r(9, 7, 2, blink ? 1 : 2, '#1b1b35'); r(6, 10, 4, 1, '#1b1b35');
  if (tokMood !== 'bad') { r(5, 9, 1, 1, '#1b1b35'); r(10, 9, 1, 1, '#1b1b35'); }
  r(4, 13, 2, 2, '#8f96c9'); r(10, 13, 2, 2, '#8f96c9');
}

