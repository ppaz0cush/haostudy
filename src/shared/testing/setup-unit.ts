import { MemoryStorage } from './memory-storage';
import './steady-clock';

// Tests that use view state or the journal need one.
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: new MemoryStorage(),
});
