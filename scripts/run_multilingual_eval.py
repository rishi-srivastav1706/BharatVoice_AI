import argparse
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from app.agents.response_agent import generate_response


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CASES = ROOT / "evaluation" / "language_cases.json"
DEFAULT_OUTPUT = ROOT / "evaluation" / "results" / "latest.json"


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Run a live Sarvam multilingual response smoke evaluation."
    )
    parser.add_argument("--cases", type=Path, default=DEFAULT_CASES)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument(
        "--limit",
        type=int,
        default=0,
        help="Run only the first N cases (0 means all cases).",
    )
    args = parser.parse_args()

    if args.limit < 0:
        parser.error("--limit cannot be negative.")

    cases = json.loads(args.cases.read_text(encoding="utf-8"))
    if args.limit:
        cases = cases[:args.limit]

    results = []
    failures = 0

    print(f"Running {len(cases)} live Sarvam language checks. API usage may incur charges.\n")

    for case in cases:
        language_code = case["language_code"]
        prompt = case["prompt"]
        started = time.perf_counter()

        try:
            response = generate_response(
                user_message=prompt,
                language_code=language_code,
            )
            status = "success"
            error = None
        except Exception as exc:
            response = ""
            status = "error"
            error = str(exc)
            failures += 1

        latency_ms = round((time.perf_counter() - started) * 1000, 2)
        results.append({
            "language_code": language_code,
            "prompt": prompt,
            "status": status,
            "latency_ms": latency_ms,
            "response": response,
            "error": error,
        })
        print(f"{language_code:6} | {status:7} | {latency_ms:9.2f} ms")
        if response:
            print(f"       | {response.replace(chr(10), ' ')[:220]}")

    output = {
        "project": "BharatVoice AI",
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "total_cases": len(results),
        "successful_cases": len(results) - failures,
        "failed_cases": failures,
        "results": results,
        "human_review": {
            "language_fidelity": "not automatically scored",
            "factual_quality": "not automatically scored",
            "naturalness": "not automatically scored",
            "speech_quality": "not automatically scored by this script"
        }
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(output, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"\nSaved evaluation results to: {args.output}")
    print("Review language fidelity, factual quality, and naturalness manually.")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
