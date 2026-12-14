# Evaluation and failure analysis

The project includes **102 synthetic English questions**. Six fictional documents contain 24 policy sections. The same documents appear across all tests. New wording tests generalization to other questions about those rules. It cannot establish accuracy on new stores, other languages or real customers.

## Main benchmark

Each of the 24 [cases](evaluation/cases.json) has one relevant section and a separately written reference summary. The saved [run](evaluation/results.json) used Apple Silicon CPU inference.

| Measure | Result |
| --- | ---: |
| Precision@1 and recall@1 | 1.0000 |
| Precision@3 | 0.3333 |
| Recall@3 | 1.0000 |
| Mean ROUGE-L F1, draft / extract | 0.2484 / 0.5315 |
| Corpus BLEU, draft / extract | 4.15 / 23.58 |
| Conditional reference perplexity | 6.29 |
| Median engine time | 19.5 ms |
| Demo index construction | 39 ms |

With one labeled relevant passage, the ceiling for precision@3 is one third. The ranking measures use unfiltered top results. ROUGE-L uses stemming and BLEU uses SacreBLEU with effective order. Both measure overlap with a single reference. Neither verifies factual completeness. Perplexity is the exponential of total teacher-forced negative log likelihood divided by the number of reference tokens including EOS, conditioned on the retrieved prompt. This measures the generator on the references. It does not score the correctness of copied text.

The timer covers search through extraction, with models already loaded. Reference scoring, HTTP, UI rendering and cold start are excluded. Expect timing differences on other machines. Re-running the scripts updates the JSON reports. This page records the original release measurement.

## Three additional checks

| Set | Right section shown | Required detail in extract | Correctly returned no match |
| --- | ---: | ---: | ---: |
| Indirect wording | 9/12 | Not labeled | 5/6 |
| Detail questions used during development | 24/24 | 24/24 | 2/6 |
| Separate holdout questions | 23/24 | 20/24 | 3/6 |

See [per-question results](evaluation/stress.json). A detail counts only when the correct section appears first and the extract contains the labeled phrase, ignoring case. Abstention means no returned extract. A related passage with a warning still counts as a returned extract. Across all sets the system declined 10 of 18 questions that had no answer. Eight returned related text. This matters for questions about availability, pricing or a missing policy.

## What changed after review

The original algorithm mixed question and draft scores 75/25 without the heading. The revised algorithm uses equal weights, includes the heading and asks FLAN-T5 to summarize an answer using the context. The [paired experiment](evaluation/comparison.json) fixes the index and compares both algorithms, changing these factors together.

| Required detail | Original | Revised |
| --- | ---: | ---: |
| Development set | 15/24 | 24/24 |
| Holdout set | 21/24 | 20/24 |

The aggregate rose from 36 to 44 of 48. The holdout lost three facts and gained two. The improvement on development cases does not demonstrate a general improvement. On the holdout, a question about resending a company invoice retrieved the correct section but omitted the email option. The application therefore keeps the full passage visible. A future comparison needs fresh examples and independent judgments.

Regression testing also caught a wrapped PDF negation, a DOCX heading returned alone, an empty FAISS query and an incomplete launcher installation. The test suite covers ingestion, file isolation, removal, malformed inputs, local assets, model checksums and four concurrent workers completing sixteen file cycles. The launcher was checked separately on macOS. Other operating systems have setup instructions but were not tested.
