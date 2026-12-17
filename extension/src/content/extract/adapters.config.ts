export interface SiteAdapter {
  id: string;
  hostMatch: RegExp;
  titleSelectors: string[];
  statementSelectors: string[];
  constraintsSelectors: string[];
  examplesSelectors: string[];
  codeEditorSelectors: string[];
}

export const SITE_ADAPTERS: SiteAdapter[] = [
  // unverified (not checked in live browser)
  {
    id: "leetcode",
    hostMatch: /(^|\.)leetcode\.com$/i,
    titleSelectors: [
      '[data-cy="question-title"]',
      'a[href*="/problems/"]',
      "div.text-title-large",
      "h1",
    ],
    statementSelectors: [
      '[data-track-load="description_content"]',
      '[data-cy="question-detail-main-tabs"] [class*="description"]',
      "div.elfjS",
      "article",
    ],
    constraintsSelectors: [
      '[data-track-load="description_content"] ul',
    ],
    examplesSelectors: [
      '[data-track-load="description_content"] pre',
    ],
    codeEditorSelectors: [
      ".monaco-editor .view-lines",
      ".CodeMirror .CodeMirror-code",
    ],
  },
  // unverified (not checked in live browser)
  {
    id: "codeforces",
    hostMatch: /(^|\.)codeforces\.(com|ml)$/i,
    titleSelectors: [
      ".problem-statement .header .title",
      ".problem-statement .title",
      "h1",
    ],
    statementSelectors: [
      ".problem-statement",
    ],
    constraintsSelectors: [
      ".problem-statement .time-limit",
      ".problem-statement .memory-limit",
    ],
    examplesSelectors: [
      ".problem-statement .sample-tests",
      ".problem-statement .sample-test",
    ],
    codeEditorSelectors: [
      "#sourceCodeTextarea",
      ".ace_editor .ace_content",
      "textarea[name='source']",
    ],
  },
  // unverified (not checked in live browser)
  {
    id: "codechef",
    hostMatch: /(^|\.)codechef\.com$/i,
    titleSelectors: [
      "#problem-statement h1",
      '[class*="problem-title"]',
      "h1",
    ],
    statementSelectors: [
      "#problem-statement",
      '[data-testid="problem-statement"]',
      "article",
    ],
    constraintsSelectors: [
      "#problem-statement #constraints",
    ],
    examplesSelectors: [
      "#problem-statement pre",
    ],
    codeEditorSelectors: [
      ".ace_editor .ace_content",
      ".monaco-editor .view-lines",
      "textarea",
    ],
  },
  // unverified (not checked in live browser)
  {
    id: "hackerrank",
    hostMatch: /(^|\.)hackerrank\.com$/i,
    titleSelectors: [
      "h1.ui-icon-label",
      ".challenge-page-header h1",
      "h1",
    ],
    statementSelectors: [
      ".challenge-body-html",
      ".problem-statement",
      '[data-analytics="ChallengeDescription"]',
    ],
    constraintsSelectors: [
      ".challenge_constraints",
    ],
    examplesSelectors: [
      ".challenge_sample_input",
      ".challenge_sample_output",
    ],
    codeEditorSelectors: [
      ".monaco-editor .view-lines",
      ".CodeMirror .CodeMirror-code",
    ],
  },
  // unverified (not checked in live browser)
  {
    id: "atcoder",
    hostMatch: /(^|\.)atcoder\.jp$/i,
    titleSelectors: [
      "#main-container .h2",
      "span.h2",
      "h1",
    ],
    statementSelectors: [
      "#task-statement .lang-en",
      "#task-statement",
    ],
    constraintsSelectors: [
      "#task-statement section",
    ],
    examplesSelectors: [
      "#task-statement pre",
    ],
    codeEditorSelectors: [
      ".ace_editor .ace_content",
      ".CodeMirror .CodeMirror-code",
      "textarea[name='sourceCode']",
    ],
  },
  // unverified (not checked in live browser)
  {
    id: "geeksforgeeks",
    hostMatch: /(^|\.)geeksforgeeks\.org$/i,
    titleSelectors: [
      '[class*="problems_header_content__title"] h3',
      "h1",
      "h3",
    ],
    statementSelectors: [
      '[class*="problems_problem_content"]',
      "article.problem-statement",
      "article",
    ],
    constraintsSelectors: [],
    examplesSelectors: [
      '[class*="problems_problem_content"] pre',
    ],
    codeEditorSelectors: [
      ".ace_editor .ace_content",
      ".monaco-editor .view-lines",
    ],
  },
  // unverified (not checked in live browser)
  {
    id: "cses",
    hostMatch: /(^|\.)cses\.fi$/i,
    titleSelectors: [
      ".title-block h1",
      "h1",
    ],
    statementSelectors: [
      ".content .md",
      ".content",
    ],
    constraintsSelectors: [
      ".task-constraints",
    ],
    examplesSelectors: [
      ".content pre",
    ],
    codeEditorSelectors: [
      "textarea",
    ],
  },
  // unverified (not checked in live browser)
  {
    id: "hackerearth",
    hostMatch: /(^|\.)hackerearth\.com$/i,
    titleSelectors: [
      ".problem-title",
      "h1",
    ],
    statementSelectors: [
      ".problem-description",
      '[data-testid="problem-statement"]',
      ".description",
    ],
    constraintsSelectors: [
      ".problem-constraints",
    ],
    examplesSelectors: [
      ".input-output-container pre",
    ],
    codeEditorSelectors: [
      ".ace_editor .ace_content",
      ".monaco-editor .view-lines",
    ],
  },
  // unverified (not checked in live browser)
  {
    id: "codingninjas",
    hostMatch: /(^|\.)(codingninjas\.com|naukri\.com)$/i,
    titleSelectors: [
      '[data-testid="problem-title"]',
      "h1",
    ],
    statementSelectors: [
      '[data-testid="problem-description"]',
      ".problem-statement-container",
      "article",
    ],
    constraintsSelectors: [],
    examplesSelectors: [
      "pre",
    ],
    codeEditorSelectors: [
      ".monaco-editor .view-lines",
      ".CodeMirror .CodeMirror-code",
    ],
  },
];
