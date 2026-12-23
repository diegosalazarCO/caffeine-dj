import { parentPort, workerData } from 'node:worker_threads';
import { analyseFile } from './analysis.ts';

parentPort!.postMessage(analyseFile(workerData));
