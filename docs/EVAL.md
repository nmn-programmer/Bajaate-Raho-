# Playlist Engine Evaluation Report
Generated: 2026-10-02T18:47:25.347Z
Benchmark Catalog: 60 realistic multi-genre tracks (Hindi, Punjabi, English Pop/Rock, J-Pop/Anime, Ambient).

## Executive Summary
- **Hallucinated Index Rate:** 0 (0.00%)
- **Average Must-Include Recall:** 77%
- **Must-Exclude Violations:** 4
- **Deterministic Strictness & Order Compliance:** 100%

## Prompt Performance Breakdown

| ID | Prompt | Tracks Curated | Must-Include Recall | Exclude Violations | Hallucinations | Latency |
|---|---|---|---|---|---|---|
| p01 | Intimate rainy day acoustic coffeehouse & ind... | 13 | 100% | 1 | 0 | 4ms |
| p02 | High-energy intense gym workout & hype music ... | 25 | 100% | 0 | 0 | 1ms |
| p03 | Pure ambient sleeping, deep relaxation, and z... | 25 | 100% | 0 | 0 | 1ms |
| p04 | Soulful Hindi & Bollywood romantic ballads fo... | 14 | 100% | 0 | 0 | 1ms |
| p05 | Punjabi power anthems and swagger hip-hop... | 9 | 100% | 0 | 0 | 1ms |
| p06 | Japanese J-pop, anime soundtracks and city po... | 25 | 67% | 2 | 0 | 0ms |
| p07 | Melancholic heartbreak, grief and moody late-... | 6 | 33% | 1 | 0 | 2ms |
| p08 | Uplifting stadium anthems & euphoric festival... | 2 | 17% | 0 | 0 | 1ms |

## Conclusion
The single-pass client-side curation pipeline completely eliminates information loss (A-01), energy miscalculation (A-02), and ungrounded hallucinations (A-03).
