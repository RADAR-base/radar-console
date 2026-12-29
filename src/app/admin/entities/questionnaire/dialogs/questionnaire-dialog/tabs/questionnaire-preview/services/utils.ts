import {AnswerWithTimeLog} from '../models/kafka';
import {AppQuestionConditionalLogic} from '../../../../../models/questionnaire';

// Keep identical to evaluateConditionalLogic in test-questionnaire-app
// (src/app/pages/questions/containers/questions-page/questions-page.component.ts).
export function evaluateConditionalLogic(answers: Record<string, AnswerWithTimeLog>, conditionalLogic: AppQuestionConditionalLogic) {
  return conditionalLogic.some(group => group.every(rule => evaluateRule(answers[rule.operand]?.value, rule.operator, rule.value)));
}

function evaluateRule(operand: unknown, operator: string, value: string): boolean {
  const empty = operand === null || operand === undefined || operand === '' || (Array.isArray(operand) && operand.length === 0);
  if (operator === 'isEmpty') return empty;
  if (operator === 'isNotEmpty') return !empty;
  if (empty) return false;

  const contains = Array.isArray(operand) ? operand.includes(value) : String(operand).includes(value);
  switch (operator) {
    case 'equal':
      return Array.isArray(operand) ? operand.includes(value) : operand === value;
    case 'notEqual':
      return Array.isArray(operand) ? !operand.includes(value) : operand !== value;
    case 'greaterThan':
      return comparable(operand) > comparable(value);
    case 'greaterThanOrEqual':
      return comparable(operand) >= comparable(value);
    case 'lessThan':
      return comparable(operand) < comparable(value);
    case 'lessThanOrEqual':
      return comparable(operand) <= comparable(value);
    case 'contains':
      return contains;
    case 'doesNotContain':
      return !contains;
    case 'matchRegexp':
      try {
        return new RegExp(value).test(String(operand));
      } catch {
        return false;
      }
    default:
      // Unknown operator: hide the question so the gap shows up in the preview instead of passing silently.
      return false;
  }
}

/** "HH:mm" times compare as minutes since midnight; numbers and epoch-ms dates compare as numbers. */
function comparable(value: unknown): number {
  const text = String(value);
  const time = /^(\d{1,2}):(\d{2})$/.exec(text);
  return time ? Number(time[1]) * 60 + Number(time[2]) : Number(text);
}


export function extractPlaceholders(str?: string) {
  const matches = str?.match(/\[([^[\]]+)]/g);
  if (!matches) {
    return [];
  }
  return matches.map(match => match.slice(1, -1));
}
