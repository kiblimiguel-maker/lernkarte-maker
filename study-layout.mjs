import { parseLearningGoalBullets } from './learning-goals.mjs';

// Estimate the number of reading lines without constructing (or laying out)
// thousands of cards. Explicit breaks count even in a very short answer.
function lines(text, columns) {
  if (text.length <= columns && !/[\r\n\u2028\u2029]/u.test(text)) return 1;
  return text.split(/\r\n?|[\n\u2028\u2029]/u)
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / columns)), 0);
}

export function isStudyPassage(text) {
  return lines(text, 26) >= 4;
}

function sideSize({ term, exampleSentence, bullets, verb }) {
  if (verb) return 'large';
  // Examples and list items use smaller type than the primary term.
  const exampleLines = exampleSentence ? lines(exampleSentence, 52) : 0;
  if (bullets) {
    const rows = bullets.reduce((sum, item) => sum + lines(item, 44), 0);
    return rows + exampleLines > 5 || bullets.length > 3 ? 'large' : 'medium';
  }
  const termLines = lines(term, 26);
  if (!exampleLines && termLines <= 2) return 'compact';
  return termLines + exampleLines * .6 > 4 ? 'large' : 'medium';
}

// Always use the whole deck, even when resuming a smaller retry round.
export function studyDeckLayout(cards, readSide) {
  let size = 'compact';
  let hasGoals = false, hasPractice = false;
  for (const card of cards) {
    let goal;
    if (size === 'large') {
      // Only the mode bar can still affect the frame. Skip expensive verb parsing.
      goal = parseLearningGoalBullets(card.front) || parseLearningGoalBullets(card.back);
    } else {
      const front = readSide(card, 'front');
      const back = readSide(card, 'back');
      goal = front.bullets || back.bullets;
      for (const side of [front, back]) {
        const value = sideSize(side);
        if (value === 'large' || size === 'compact') size = value;
      }
    }
    if (goal) hasGoals = true;
    else hasPractice = true;
    if (size === 'large' && hasGoals && hasPractice) break;
  }
  return { size, mixedModes: hasGoals && hasPractice };
}
