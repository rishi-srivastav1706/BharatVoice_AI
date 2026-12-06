# Multilingual evaluation

`language_cases.json` contains one short smoke-test prompt for each of the 11 configured language codes.

Run from the repository root after setting `SARVAM_API_KEY` in `.env`:

```powershell
python scripts/run_multilingual_eval.py
```

Run only the first three cases:

```powershell
python scripts/run_multilingual_eval.py --limit 3
```

The script makes live Sarvam chat calls and may consume API credits. It records response text, success/failure, and latency in `evaluation/results/latest.json`. Results are ignored by Git so that generated outputs do not overwrite the test prompts.

## Human review checklist

For each response, record a score from 1 (poor) to 5 (excellent):

1. **Language fidelity:** Is the answer actually in the requested language and script?
2. **Meaning preservation:** Does it answer the prompt without changing the intent?
3. **Naturalness:** Does it sound like a natural speaker rather than a literal translation?
4. **Factual quality:** Is the content correct, appropriately cautious, and free of invented details?
5. **Voice suitability:** Is the response concise and clear when played through TTS?

This smoke test is not a benchmark and does not automatically prove language quality. A credible portfolio evaluation should retain the prompts, model configuration, date, raw outputs, latency, and human-review scores.
