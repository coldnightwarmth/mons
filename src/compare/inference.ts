import * as ort from 'onnxruntime-web/wasm';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { comparisonFile } from '../sync';
import { side } from './visual';

let session: Promise<ort.InferenceSession> | undefined;
async function open() {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: new URL(wasm, location.href).href };
  const data = await (await comparisonFile('model')).arrayBuffer();
  return ort.InferenceSession.create(new Uint8Array(data));
}
export async function embed(input: Float32Array) {
  session ??= open().catch((err) => {
    session = undefined;
    throw err;
  });
  const net = await session;
  const pixels = new ort.Tensor('float32', input, [1, 3, side, side]);
  try {
    const { last_hidden_state: h } = await net.run({ pixel_values: pixels });
    const hidden = (h.data as Float32Array).slice();
    h.dispose();
    return hidden;
  } finally {
    pixels.dispose();
  }
}
