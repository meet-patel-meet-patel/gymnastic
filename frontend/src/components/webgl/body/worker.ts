/// <reference lib="webworker" />
import { runJob, type Job } from './mesher';

self.onmessage = (e: MessageEvent<Job>) => {
  const part = runJob(e.data);
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(part, [part.position.buffer, part.normal.buffer, part.ao.buffer, part.index.buffer]);
};
