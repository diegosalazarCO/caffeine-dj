// One of the files that share every figure in every room. `in-rooms.ts` reads from its name which figures it takes.
import { describeInRooms } from './in-rooms.ts';

describeInRooms(import.meta.url);
