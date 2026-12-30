import { repair } from './heal';

self.onmessage = (event: MessageEvent<{ image: ImageData; mask: Uint8Array }>) => {
  try {
    const result = repair(event.data.image, event.data.mask);
    self.postMessage({ result }, { transfer: [result.data.buffer] });
  } catch (e) {
    self.postMessage({ error: (e as Error).message });
  }
};
