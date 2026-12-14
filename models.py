"""Local CPU inference. All downloads are explicit, pinned and verified."""

import hashlib
import os
import shutil
from pathlib import Path
from urllib.request import urlopen

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

HOME = Path(os.getenv("TRAILDESK_HOME", Path(__file__).parent / ".local")).resolve()
MODELS = HOME / "models"
REPOS = {
    "minilm": "Xenova/all-MiniLM-L6-v2/resolve/751bff37182d3f1213fa05d7196b954e230abad9",
    "t5": "Xenova/flan-t5-small/resolve/311454e83bc784267fd7eef5940ee854144abbec",
}
HASHES = {
    "minilm/model_quantized.onnx": "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
    "minilm/tokenizer.json": "da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0",
    "t5/decoder_model_quantized.onnx": "7f090cbd1281a9c896a070b424ceb18df45da6e78d16895a14c72387708db216",
    "t5/encoder_model_quantized.onnx": "968ce399b8dcdfd4c36833db51e9f78f327f7272ee9e2777fc2b3c8693208e90",
    "t5/tokenizer.json": "d7af4599a1914d04aaf44839418757f40ccca4c78033edeba369484978378335",
}


def verified(file, digest):
    if not file.exists():
        return False
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest() == digest


def prepare():
    for key, digest in HASHES.items():
        file = MODELS / key
        if verified(file, digest):
            continue
        file.parent.mkdir(parents=True, exist_ok=True)
        name, leaf = key.split("/")
        path = "onnx/" + leaf if leaf.endswith(".onnx") else leaf
        print("Downloading", key, flush=True)
        tmp = file.with_suffix(".part")
        with (
            urlopen(
                f"https://huggingface.co/{REPOS[name]}/{path}", timeout=90
            ) as response,
            tmp.open("wb") as out,
        ):
            shutil.copyfileobj(response, out)
        if not verified(tmp, digest):
            raise ValueError(f"Invalid download for {key}. Run python models.py again.")
        tmp.replace(file)


def session(name):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    options.inter_op_num_threads = 1
    options.enable_cpu_mem_arena = False
    return ort.InferenceSession(
        str(MODELS / (name + "_quantized.onnx")),
        options,
        providers=["CPUExecutionProvider"],
    )


class Models:
    def __init__(self):
        ort.disable_telemetry_events()
        self.bert = Tokenizer.from_file(str(MODELS / "minilm/tokenizer.json"))
        self.bert.enable_truncation(max_length=256)
        self.bert.enable_padding()
        self.embedder = session("minilm/model")
        self.t5 = Tokenizer.from_file(str(MODELS / "t5/tokenizer.json"))
        self.t5.no_padding()
        self.t5.enable_truncation(max_length=512)
        self.encoder = session("t5/encoder_model")
        self.decoder = session("t5/decoder_model")

    def embed(self, texts):
        vectors = []
        for start in range(0, len(texts), 4):
            batch = self.bert.encode_batch(texts[start : start + 4])
            ids = np.array([b.ids for b in batch], np.int64)
            mask = np.array([b.attention_mask for b in batch], np.int64)
            hidden = self.embedder.run(
                None,
                {
                    "input_ids": ids,
                    "attention_mask": mask,
                    "token_type_ids": np.zeros_like(ids),
                },
            )[0]
            pooled = (hidden * mask[..., None]).sum(1) / mask.sum(1, keepdims=True)
            vectors.append(
                pooled / np.maximum(np.linalg.norm(pooled, axis=1, keepdims=True), 1e-9)
            )
        return np.vstack(vectors).astype("float32")

    def context(self, query, passages):
        context = " ".join(passages)
        # Reserve the question and EOS when passages exceed the encoder window.
        prefix = self.t5.encode(
            "Summarize the answer to the question based on this text.",
            add_special_tokens=False,
        ).ids
        tail = self.t5.encode(query).ids[:160]
        tail[-1] = 1
        body = self.t5.encode(context, add_special_tokens=False).ids
        ids = np.array(
            [prefix + body[: 512 - len(prefix) - len(tail)] + tail], np.int64
        )
        mask = np.ones_like(ids)
        hidden = self.encoder.run(None, {"input_ids": ids, "attention_mask": mask})[0]
        return {"encoder_attention_mask": mask, "encoder_hidden_states": hidden}

    def logits(self, state, ids):
        return self.decoder.run(
            ["logits"], dict(state, input_ids=np.array([ids], np.int64))
        )[0][0]

    def generate(self, state):
        ids = [0]
        for _ in range(56):
            scores = self.logits(state, ids)[-1]
            for a, b, c in zip(ids, ids[1:], ids[2:]):
                if [a, b] == ids[-2:]:
                    scores[c] = -np.inf
            token = int(scores.argmax())
            if token == 1:
                break
            ids.append(token)
        return self.t5.decode(ids[1:]).strip()

    def nll(self, state, reference):
        targets = self.t5.encode(reference).ids
        logits = self.logits(state, [0] + targets[:-1]).astype("float64")
        losses = (
            np.logaddexp.reduce(logits, axis=1)
            - logits[np.arange(len(targets)), targets]
        )
        return float(losses.sum()), len(targets)


if __name__ == "__main__":
    prepare()
    print("Local models verified.")
