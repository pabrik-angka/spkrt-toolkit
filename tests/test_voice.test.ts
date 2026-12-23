// T-030 (D-046): unit test pembungkus Web Speech API (src/features/search/domain/voice.ts).
import assert from "node:assert/strict";
import test from "node:test";
import { getRecognition, startVoice, voiceErrorText } from "../src/features/search/domain/voice.ts";

function makeFakeRecognition() {
  const instances: FakeRecognition[] = [];
  class FakeRecognition {
    lang: string;
    interimResults: boolean;
    continuous: boolean;
    started: boolean;
    stopped: boolean;
    aborted: boolean;
    onresult: ((event: { results: unknown[] }) => void) | null;
    onerror: ((event: { error: string }) => void) | null;
    onend: (() => void) | null;
    constructor() {
      this.lang = "";
      this.interimResults = false;
      this.continuous = true;
      this.started = false;
      this.stopped = false;
      this.aborted = false;
      this.onresult = null;
      this.onerror = null;
      this.onend = null;
      instances.push(this);
    }
    start() {
      this.started = true;
    }
    stop() {
      this.stopped = true;
    }
    abort() {
      this.aborted = true;
    }
    emitResult(transcript: string, isFinal: boolean) {
      const item: { transcript: string }[] & { isFinal?: boolean } = [{ transcript }];
      item.isFinal = isFinal;
      this.onresult?.({ results: [item] });
    }
    emitError(code: string) {
      this.onerror?.({ error: code });
    }
    emitEnd() {
      this.onend?.();
    }
  }
  return { FakeRecognition, instances };
}

test("getRecognition memilih SpeechRecognition, webkitSpeechRecognition, atau null", () => {
  const A = function () {};
  const B = function () {};
  assert.equal(getRecognition({ SpeechRecognition: A, webkitSpeechRecognition: B }), A);
  assert.equal(getRecognition({ webkitSpeechRecognition: B }), B);
  assert.equal(getRecognition({}), null);
  assert.equal(getRecognition(null), null);
});

test("voiceErrorText memetakan empat kelompok galat sesuai spesifikasi D-046", () => {
  assert.equal(voiceErrorText("not-allowed"), "Izin mikrofon ditolak. Aktifkan di setelan peramban.");
  assert.equal(voiceErrorText("service-not-allowed"), "Izin mikrofon ditolak. Aktifkan di setelan peramban.");
  assert.equal(voiceErrorText("network"), "Pencarian suara butuh internet. Gunakan ketik.");
  assert.equal(voiceErrorText("no-speech"), "Suara tidak terdengar. Coba lagi.");
  assert.equal(voiceErrorText("aborted"), "Pencarian suara gagal. Coba lagi.");
  assert.equal(voiceErrorText("audio-capture"), "Pencarian suara gagal. Coba lagi.");
  assert.equal(voiceErrorText(undefined), "Pencarian suara gagal. Coba lagi.");
});

test("startVoice menyetel lang id-ID, interimResults true, continuous false dan membuang titik akhir", () => {
  const { FakeRecognition, instances } = makeFakeRecognition();
  const texts: { text: string; isFinal: boolean }[] = [];
  let ended = 0;
  const session = startVoice(FakeRecognition, {
    onText: (text, isFinal) => texts.push({ text, isFinal }),
    onError: () => assert.fail("tidak boleh ada error"),
    onEnd: () => {
      ended += 1;
    },
  });

  assert.equal(instances.length, 1);
  const rec = instances[0];
  assert.equal(rec.started, true);
  assert.equal(rec.lang, "id-ID");
  assert.equal(rec.interimResults, true);
  assert.equal(rec.continuous, false);

  rec.emitResult("  ber  ", false);
  rec.emitResult(" beras. ", true);
  assert.deepEqual(texts, [
    { text: "ber", isFinal: false },
    { text: "beras", isFinal: true },
  ]);

  session.stop();
  assert.equal(rec.stopped, true);
  rec.emitEnd();
  assert.equal(ended, 1);
});

test("startVoice tidak memanggil callback apa pun sesudah abort()", () => {
  const { FakeRecognition, instances } = makeFakeRecognition();
  const calls: unknown[] = [];
  const session = startVoice(FakeRecognition, {
    onText: (text, isFinal) => calls.push(["text", text, isFinal]),
    onError: (msg) => calls.push(["error", msg]),
    onEnd: () => calls.push(["end"]),
  });

  const rec = instances[0];
  session.abort();
  assert.equal(rec.aborted, true);

  rec.emitResult("beras.", true);
  rec.emitError("network");
  rec.emitEnd();
  assert.deepEqual(calls, []);
});
