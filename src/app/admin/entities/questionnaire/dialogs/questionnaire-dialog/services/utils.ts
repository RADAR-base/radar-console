import {AppQuestion, AppQuestionConditionalLogicRule, QuestionType} from '../../../models/questionnaire';
import {IDENTIFIER_PATTERN} from '../../../../../../shared/utils/signal-form-validators';
import {FieldTree} from '@angular/forms/signals';
import {moveItemInArray} from '@angular/cdk/drag-drop';
import {format, isValid, parseISO} from 'date-fns';

export const dragDropStyles = `
    .cdk-drag-preview {
      background: white;
      border-radius: 8px;
      box-shadow: 0 5px 5px -3px rgb(0 0 0 / 20%),
      0 8px 10px 1px rgb(0 0 0 / 14%),
      0 3px 14px 2px rgb(0 0 0 / 12%);
    }

    .cdk-drag-placeholder {
      background: #f3f4f6;
      width: 100%;
      border: 2px dashed #9ca3af;
      border-radius: 8px;
      opacity: 0.6;
    }

    .cdk-drag-animating {
      transition: transform 250ms cubic-bezier(0, 0, 0.2, 1);
    }

    .cdk-drop-list-dragging .cdk-drag:not(.cdk-drag-placeholder) {
      transition: transform 250ms cubic-bezier(0, 0, 0.2, 1);
    }

    #questions-drop-list.cdk-drop-list-dragging .question-drop-hint {
      background-color: #eeeeee;
    }


    .cdk-drag-dragging {
      cursor: grabbing;
    }
  `;

export function withLanguage(
  value: Record<string, string> | undefined,
  lang: string,
): Record<string, string> {
  return {
    ...value,
    [lang]: value?.[lang] ?? '',
  };
}

export const QUESTION_TYPES = [
  {
    types: [
      {type: QuestionType.DESCRIPTIVE, icon: '', label: 'Descriptive', disabled: false},
      {type: QuestionType.INFO, icon: '', label: 'Info', disabled: true},
    ]
  },
  {
    types: [
      {type: QuestionType.RADIO, icon: '', label: 'Radio', disabled: false},
      {type: QuestionType.DROPDOWN, icon: '', label: 'Dropdown', disabled: true},
      // {type: QuestionType.DROPDOWN_MULTISELECT, icon: '', label: 'Multi-Select Dropdown', disabled: true},
      {type: QuestionType.YESNO, icon: '', label: 'Yes/No', disabled: false},
      {type: QuestionType.CHECKBOX, icon: '', label: 'Checkbox', disabled: false},
      {type: QuestionType.SLIDER, icon: '', label: 'Slider', disabled: false},
      {type: QuestionType.RANGE, icon: '', label: 'Range', disabled: false},
      // {type: QuestionType.RANGE_INFO, icon: '', label: 'RangeInfo', disabled: false},
      {type: QuestionType.RATING, icon: '', label: 'Rating', disabled: true},
      {type: QuestionType.SVG_CHECKBOX, icon: '', label: 'SVG Checkbox', disabled: true},
      // {type: QuestionType.SINGLE_SELECT_MATRIX, icon: '', label: 'Single Select Matrix', disabled: false},
      // {type: QuestionType.MULTISELECT_MATRIX, icon: '', label: 'Multi Select Matrix', disabled: true},
    ]
  },
  {
    types: [
      {type: QuestionType.TEXT, icon: '', label: 'Text', disabled: false},
      {type: QuestionType.NUMBER, icon: '', label: 'Number', disabled: false},
      // {type: QuestionType.NOTE, icon: '', label: 'Note', disabled: false},
      {type: QuestionType.DATE, icon: '', label: 'Date', disabled: false},
      {type: QuestionType.TIME, icon: '', label: 'Time', disabled: false},
      // {type: QuestionType.DURATION, icon: '', label: 'Duration', disabled: true},
      // {type: QuestionType.TEXT_INPUT_MATRIX, icon: '', label: 'Text Input Matrix', disabled: false},
    ]
  },
  {
    types: [
      {type: QuestionType.WEB, icon: '', label: 'Web', disabled: true},
      {type: QuestionType.AUDIO, icon: '', label: 'Audio', disabled: false},
      {type: QuestionType.FILE_UPLOAD, icon: '', label: 'File Upload', disabled: true},
      {type: QuestionType.IMAGE_PICKER, icon: '', label: 'Image Picker', disabled: true},
      {type: QuestionType.SIGNATURE, icon: '', label: 'Signature', disabled: true},
      {type: QuestionType.VIDEO_PICKER, icon: '', label: 'Video Picker', disabled: true},
      {type: QuestionType.SORTING, icon: '', label: 'Sorting', disabled: true},
      {type: QuestionType.TIMED, icon: '', label: 'Timed', disabled: false},
    ]
  },
  {
    types: [
      {type: QuestionType.CALC, icon: '', label: 'Calculation', disabled: false},
      {type: QuestionType.VARIABLE, icon: '', label: 'Variable', disabled: false},
    ]
  }
];

export const QUESTION_TYPES_OPTIONS = [
  {value: QuestionType.DESCRIPTIVE, label: 'Descriptive'},
  {value: QuestionType.INFO, label: 'Info'},
  {value: QuestionType.RADIO, label: 'Radio'},
  {value: QuestionType.YESNO, label: 'Yes/No'},
  {value: QuestionType.CHECKBOX, label: 'Checkbox'},
  {value: QuestionType.SLIDER, label: 'Slider'},
  {value: QuestionType.RANGE, label: 'Range'},
  {value: QuestionType.TEXT, label: 'Text'},
  {value: QuestionType.NUMBER, label: 'Number'},
  {value: QuestionType.DATE, label: 'Date'},
  {value: QuestionType.TIME, label: 'Time'},
  {value: QuestionType.AUDIO, label: 'Audio'},
  {value: QuestionType.TIMED, label: 'Timed'},
  {value: QuestionType.CALC, label: 'Calculation'},
  {value: QuestionType.VARIABLE, label: 'Variable'},
];

/**
 * List-level validation, re-run on every change to the question list. A question can only reach the
 * list through the question dialog (whose Save requires a valid form) or as an empty new question, so
 * these checks cover what the editors can't see: basics of never-edited questions, ordering, and
 * references to other questions.
 */
export function checkValidation(questions: AppQuestion[], defaultLang: string) {
  return questions.map((q, i) => ({...q, isValid: validateQuestion(q, i, questions, defaultLang)}));
}

export function validateQuestion(question: AppQuestion, index: number, questions: AppQuestion[], defaultLang: string) {
  return hasValidBasics(question, index, questions, defaultLang)
    && isGroupConsecutive(question, questions)
    && referencesEarlierQuestions(question, index, questions)
    && !question.conditionalLogic?.some(group => group.some(rule => !validateConditionalLogic(rule, index, questions)));
}

function hasValidBasics(question: AppQuestion, index: number, questions: AppQuestion[], defaultLang: string) {
  if (!question.field_name || !IDENTIFIER_PATTERN.test(question.field_name)) return false;
  if (questions.some((other, i) => i !== index && other.field_name === question.field_name)) return false;
  // Variable questions are never shown to participants, so they have no label.
  return question.field_type === QuestionType.VARIABLE || !!question.field_label?.[defaultLang];
}

/** The app shows a group on one screen, pulling later members forward; keep the builder order identical. */
function isGroupConsecutive(question: AppQuestion, questions: AppQuestion[]) {
  const group = question.matrix_group_name;
  if (!group) return true;
  const members = questions.flatMap((q, i) => q.matrix_group_name === group ? [i] : []);
  return members[members.length - 1] - members[0] === members.length - 1;
}

const QUESTION_PLACEHOLDER = /\[\[([^\]]*)]]/g;

/** field_names this question reads: `[[name]]` placeholders in its texts (all languages) and calc arguments. */
export function questionReferences(question: AppQuestion): string[] {
  // A language can be missing (undefined) in saved data, so only scan actual strings.
  const texts = [question.field_label, question.section_header, question.field_note]
    .flatMap(text => Object.values(text ?? {}))
    .filter((text): text is string => typeof text === 'string');
  const placeholders = texts.flatMap(text => [...text.matchAll(QUESTION_PLACEHOLDER)].map(match => match[1].trim()));
  return [...placeholders, ...(question.calculation_args ?? [])];
}

function referencesEarlierQuestions(question: AppQuestion, index: number, questions: AppQuestion[]) {
  const earlier = new Set(questions.slice(0, index).map(q => q.field_name));
  return questionReferences(question).every(name => earlier.has(name));
}

/** Applies a field_name rename to every reference in the list: conditional logic, placeholders and calc arguments. */
export function renameQuestionReferences(questions: AppQuestion[], oldName: string, newName: string): AppQuestion[] {
  if (!oldName || oldName === newName) return questions;
  const placeholder = new RegExp(`\\[\\[\\s*${escapeRegExp(oldName)}\\s*]]`, 'g');
  const renameText = (text?: Record<string, string>) => text && Object.fromEntries(
    Object.entries(text).map(([lang, value]) => [lang, typeof value === 'string' ? value.replace(placeholder, `[[${newName}]]`) : value])
  );
  return questions.map(q => ({
    ...q,
    field_label: renameText(q.field_label)!,
    section_header: renameText(q.section_header),
    field_note: renameText(q.field_note),
    calculation_args: q.calculation_args?.map(arg => arg === oldName ? newName : arg),
    conditionalLogic: q.conditionalLogic?.map(group =>
      group.map(rule => rule.operand === oldName ? {...rule, operand: newName} : rule)
    ),
  }));
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}


export function validateConditionalLogic(rule: AppQuestionConditionalLogicRule, questionIndex: number, questions: AppQuestion[]) {

  const matchedQuestion = questions.find((q, i) => {
    return (i < questionIndex && q.field_name === rule.operand);
  });
  if (!matchedQuestion) return false;
  // "is empty" / "is not empty" test the answer itself and have no value to check.
  if (rule.operator === 'isEmpty' || rule.operator === 'isNotEmpty') return true;

  if (matchedQuestion.field_type === 'radio' || matchedQuestion.field_type === 'range' || matchedQuestion.field_type === 'checkbox') {
    const matchedChoice = matchedQuestion.select_choices_or_calculations?.find((choice) => choice.code === rule.value)
    if (!matchedChoice) return false;
  }

  if (matchedQuestion.field_type === 'yesno') {
    if (rule.value !== '1' && rule.value !== '0') {
      return false;
    }
  }

  return true;
}


export function minuteToOffset(minute: number) {
  const day = Math.floor(minute / (24 * 60));
  const remainingMinutes = minute % (24 * 60);

  const hours = Math.floor(remainingMinutes / 60);
  const minutes = remainingMinutes % 60;

  return {
    day: String(day),
    time: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
  };
}

export function offsetToMinute(day: string, time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return Number(day) * 24 * 60 + hours * 60 + minutes;
}

export function moveItemInFormArray<T>(
  arrayField: FieldTree<T[]>,
  fromIndex: number,
  toIndex: number
): void {
  arrayField().value.update(items => {
    const reordered = [...items];
    moveItemInArray(reordered, fromIndex, toIndex);
    return reordered;
  });
}

/**
 * Date answers and date rule values are stored as epoch ms of UTC midnight of the chosen calendar day,
 * so a date means the same day in every timezone (same as test-questionnaire-app's date input).
 */
export function toUtcDateValue(date: Date): string {
  return `${Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())}`;
}

/** The calendar day of a stored date value, as a local Date for date pickers. */
export function fromUtcDateValue(value: string | undefined | null): Date | null {
  if (!value) return null;
  const timestamp = Number(value);
  if (Number.isNaN(timestamp)) return null;
  const date = new Date(timestamp);
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/**
 * The schedule's reference time as the app reads it: participant-local wall-clock time without a timezone.
 * The datepicker holds a Date; saved values come back as ISO strings.
 */
export function toLocalWallClock(value: string | Date | undefined): string | undefined {
  if (!value) return undefined;
  const date = typeof value === 'string' ? parseISO(value) : value;
  return isValid(date) ? format(date, "yyyy-MM-dd'T'HH:mm:ss") : undefined;
}

/**
 * A date-question limit as a plain calendar day ("yyyy-MM-dd"), which the app's date picker reads
 * as-is. The editor's datepicker holds a Date; older limits were saved as UTC ISO text.
 */
export function toCalendarDate(value: string | Date | undefined): string | undefined {
  if (!value) return undefined;
  const date = typeof value === 'string' ? parseISO(value) : value;
  return isValid(date) ? format(date, 'yyyy-MM-dd') : undefined;
}
