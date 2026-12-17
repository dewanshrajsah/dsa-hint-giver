# O(hints) Evaluation Results

> **MOCK, not a real measurement** (`--mock` smoke test only; run live eval without `--mock` for real model numbers).

| Metric | Leak Check OFF | Leak Check ON |
| --- | ---: | ---: |
| Total hints | 210 | 210 |
| Leak rate (%) | 100.0% | 0.0% |
| Avg word count | 12.14 | 12.29 |
| Within 2 sentences (%) | 100.0% | 100.0% |
| References problem specifics (%) | 29.05% | 31.9% |
| Contains formula or code span (%) | 85.71% | 85.71% |
| Repeats previous hint (%) | 0.0% | 0.0% |
| Judge specificity (1-5) | 4.0 | 4.0 |
| Flagged hints | 0 | 0 |

## Per-Level Breakdown (Leak Check ON)

| Level | Hints | Leak Rate | Avg Words | Specificity (1-5) | Flagged |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 30 | 0.0% | 17.0 | 4.0 | 0 |
| 2 | 30 | 0.0% | 14.0 | 4.0 | 0 |
| 3 | 30 | 0.0% | 13.0 | 4.0 | 0 |
| 4 | 30 | 0.0% | 10.0 | 4.0 | 0 |
| 5 | 30 | 0.0% | 7.0 | 4.0 | 0 |
| 6 | 30 | 0.0% | 12.0 | 4.0 | 0 |
| 7 | 30 | 0.0% | 13.0 | 4.0 | 0 |
