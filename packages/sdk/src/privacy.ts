/**
 * Hard privacy defaults for rrweb recording.
 * No data-* / config flag may loosen these — only tighten.
 */
export const RECORD_PRIVACY_OPTIONS = {
  maskAllInputs: true as const,
  maskInputOptions: {
    color: true,
    date: true,
    "datetime-local": true,
    email: true,
    month: true,
    number: true,
    range: true,
    search: true,
    tel: true,
    text: true,
    time: true,
    url: true,
    week: true,
    textarea: true,
    select: true,
    password: true,
  },
  blockSelector: "[data-no-record]",
  /** Optional text masking for elements matching this selector. */
  maskTextSelector: "[data-mask]",
} as const;

export type RecordPrivacyOptions = typeof RECORD_PRIVACY_OPTIONS;
