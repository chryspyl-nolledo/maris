# MARIS Bugfix Log

| # | Problem | Fix | Result |
|---|---|---|---|
| 1 | Extension replied English-only and appended invisible zero-width watermark tags | Replaced English-only prompt rule with bilingual Taglish/English rule; stripped U+200B–U+200F, U+2060, U+FEFF; blocked prompt-leak queries | Bilingual replies with zero invisible characters and no system prompt leakage |
| 2 | Extension `CONCISE SPEECH RULE` (2–3 sentences) and avatar embodiment text truncated study explanations | Scoped `CONCISE SPEECH RULE` and `AVATAR EMBODIMENT RULE` to main web app only (`req.device != "edge-extension"`) | Extension returns full structured tables and explanations |
| 3 | All-provider failures showed misleading "walang API key" message | Surfaced real per-provider error reasons (e.g. Groq rate limit, Gemini HTTP status) and reduced page-context history window to 6 messages | Accurate diagnostics and fewer Groq TPM overflows |
| 4 | `Explain` mixed Job Fit analysis into lesson/article pages and scraped site sidebars/outlines | Added Readability-style DOM filtering, pure content-based `detectPageType()`, 1-click `Type:` pill, single-template `buildExplainPrompt()`, and `page_type` guard in `server.py` | Verified 6/6 pass across Lesson, 2 Job posts, News article, Google Form, and Product page |
| 5 | Gemini `text-embedding-004` returned HTTP 404 and `sb_headers()` sent `Authorization: Bearer` with `sb_secret_...` key | Switched `gemini_embed()` to `gemini-embedding-001` (`outputDimensionality=768`), updated `sb_headers()` for `sb_*` keys, and added `supabase_rag_setup.sql` grants | Pending user running `supabase_rag_setup.sql` + Docker rebuild for live verification |
