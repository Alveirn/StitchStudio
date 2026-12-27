/// <reference lib="webworker" />
import { convertImageToPattern, ConversionRequest } from '../utils/converter';

self.onmessage = (event: MessageEvent<{ id: number; payload: ConversionRequest }>) => {
  const { id, payload } = event.data;
  try {
    const result = convertImageToPattern(payload, (progress, label) => {
      self.postMessage({ id, type: 'progress', progress, label });
    });
    self.postMessage({ id, type: 'result', result });
  } catch (err) {
    self.postMessage({
      id,
      type: 'error',
      error: err instanceof Error ? err.message : 'Ошибка конвертации изображения',
    });
  }
};
