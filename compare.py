"""Reproduce the extraction experiment on a fixed index without changing app defaults."""

import json

import numpy as np

from engine import THRESHOLD, Library, split_sentences
from evaluate import ROOT
from models import Models


def original(model, q, hits):
    passages = [
        h["text"] for h in hits if h["score"] >= max(THRESHOLD, hits[0]["score"] - 0.12)
    ]
    prompt = f'Summarize the following text in one sentence about "{q}".\n\n{" ".join(passages)}'
    ids = np.array([model.t5.encode(prompt).ids], np.int64)
    mask = np.ones_like(ids)
    hidden = model.encoder.run(None, {"input_ids": ids, "attention_mask": mask})[0]
    draft = model.generate(
        {"encoder_attention_mask": mask, "encoder_hidden_states": hidden}
    )
    sentences = split_sentences(hits[0]["text"])
    v = model.embed([q, draft or q] + sentences)
    scores = v[2:] @ (0.75 * v[0] + 0.25 * v[1])
    first = int(
        np.argmax([scores[i : i + 2].mean() for i in range(max(1, len(sentences) - 1))])
    )
    return " ".join(sentences[first : first + 2])


def main():
    lib = Library(Models())
    rows, report = [], {}
    for dataset in ("details", "holdout"):
        batch = []
        for q, title, phrase in json.loads((ROOT / (dataset + ".json")).read_text()):
            if not title:
                continue
            a = lib.answer(q)
            hits = a["hits"]
            before = original(lib.model, q, hits) if a["summary"] else ""
            after = a["summary"]
            right = hits[0]["title"] == title

            def included(text, right=right, phrase=phrase):
                return right and phrase.lower() in text.lower()

            batch.append(
                {
                    "set": dataset,
                    "query": q,
                    "fact": phrase,
                    "old": before,
                    "new": after,
                    "old_hit": included(before),
                    "new_hit": included(after),
                }
            )
        report[dataset] = {
            "n": len(batch),
            "before": sum(r["old_hit"] for r in batch),
            "after": sum(r["new_hit"] for r in batch),
            "gained": sum(r["new_hit"] and not r["old_hit"] for r in batch),
            "lost": sum(r["old_hit"] and not r["new_hit"] for r in batch),
        }
        rows.extend(batch)
    print(report)
    (ROOT / "comparison.json").write_text(
        json.dumps({"metrics": report, "rows": rows}, indent=2) + "\n"
    )


if __name__ == "__main__":
    main()
