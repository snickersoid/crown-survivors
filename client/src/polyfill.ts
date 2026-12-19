// Must be the FIRST import in the app. @ton/core (pulled in by the TON Connect deposit flow)
// touches `Buffer` at module-init time; ES modules evaluate imports before the importing module's
// body, so a polyfill assignment in main.ts runs too late. Putting it in its own module that is
// imported first guarantees Buffer exists before @ton/core is evaluated.
import { Buffer } from 'buffer';
(globalThis as unknown as { Buffer?: unknown }).Buffer ||= Buffer;
